import React, { useEffect, useRef, useState } from 'react';
import {
  DocEditorOptions,
  EditableDocxBlock,
  PdfOverlayElement,
  PdfOverlayTool,
  PdfTextBlock,
  extractPdfPageTextBlocks,
  parseDocxToEditableBlocks,
} from './logic';
import { readFileAsArrayBuffer, formatBytes } from '../../lib/file-utils';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../../lib/pdf-renderer';
import {
  Type,
  Highlighter,
  Square,
  PenTool,
  MousePointer,
  ImagePlus,
  RotateCw,
  Trash2,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowUp,
  ArrowDown,
  Loader2,
  FileText,
  RotateCcw,
} from 'lucide-react';

interface DocEditorWorkspaceProps {
  file: File;
  options: DocEditorOptions;
  setOptions: React.Dispatch<React.SetStateAction<DocEditorOptions>>;
  onReset: () => void;
}

export const DocEditorWorkspace: React.FC<DocEditorWorkspaceProps> = ({
  file,
  options,
  setOptions,
  onReset,
}) => {
  const isDocx =
    file.name.toLowerCase().endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string>('');
  const [detectedBlocks, setDetectedBlocks] = useState<PdfTextBlock[]>([]);
  const [activeTool, setActiveTool] = useState<PdfOverlayTool>('select');
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);

  // Drag / Draw interaction state
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [dragStart, setDragStart] = useState<{ xPct: number; yPct: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ xPct: number; yPct: number } | null>(null);
  const [activeStroke, setActiveStroke] = useState<{ xPct: number; yPct: number }[] | null>(null);

  // Load initial document (PDF or DOCX)
  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        setLoading(true);
        const buf = await readFileAsArrayBuffer(file);
        if (isDocx) {
          const blocks = await parseDocxToEditableBlocks(buf);
          if (mounted) {
            setOptions((prev) => ({ ...prev, docxBlocks: blocks }));
            setLoading(false);
          }
          return;
        }

        const pdfDoc = await loadPdfDocument(buf);
        if (mounted) {
          setTotalPages(pdfDoc.numPages);
          setCurrentPage(1);
          setLoading(false);
        }
      } catch (err) {
        console.error('Failed to open document in editor', err);
        if (mounted) setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, [file, isDocx]);

  // Render active PDF page preview + extract editable text spans
  useEffect(() => {
    if (isDocx) return;
    let mounted = true;
    async function loadPage() {
      try {
        const buf = await readFileAsArrayBuffer(file);
        const pdfDoc = await loadPdfDocument(buf);
        const [{ dataUrl }, blocks] = await Promise.all([
          renderPdfPageToDataUrl(pdfDoc, currentPage, 1.5, 'image/jpeg', 0.9),
          extractPdfPageTextBlocks(buf, currentPage),
        ]);
        if (mounted) {
          setPagePreviewUrl(dataUrl);
          setDetectedBlocks(blocks);
          setSelectedOverlayId(null);
        }
      } catch (err) {
        console.error('Failed to render page in editor', err);
      }
    }
    loadPage();
    return () => {
      mounted = false;
    };
  }, [file, currentPage, isDocx]);

  const getRelPct = (clientX: number, clientY: number) => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { xPct: 10, yPct: 10 };
    return {
      xPct: Math.max(0, Math.min(99, ((clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(0, Math.min(99, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const addOverlay = (el: PdfOverlayElement) => {
    setOptions((prev) => ({
      ...prev,
      overlays: [...(prev.overlays || []), el],
    }));
    setSelectedOverlayId(el.id);
  };

  const updateOverlay = (id: string, patch: Partial<PdfOverlayElement>) => {
    setOptions((prev) => ({
      ...prev,
      overlays: (prev.overlays || []).map((o) => (o.id === id ? ({ ...o, ...patch } as PdfOverlayElement) : o)),
    }));
  };

  const removeOverlay = (id: string) => {
    setOptions((prev) => ({
      ...prev,
      overlays: (prev.overlays || []).filter((o) => o.id !== id),
    }));
    if (selectedOverlayId === id) setSelectedOverlayId(null);
  };

  const handleUndo = () => {
    setOptions((prev) => {
      const list = [...(prev.overlays || [])];
      list.pop();
      return { ...prev, overlays: list };
    });
    setSelectedOverlayId(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool === 'select') return;
    const pt = getRelPct(e.clientX, e.clientY);

    if (activeTool === 'text') {
      const id = `txt-${Date.now()}`;
      addOverlay({
        id,
        type: 'text',
        pageNumber: currentPage,
        xPct: pt.xPct,
        yPct: pt.yPct,
        text: 'New Text',
        fontSize: options.defaultFontSize || 14,
        color: options.defaultTextColor || '#0f172a',
        bold: false,
        whiteoutBg: false,
      });
      setActiveTool('select');
      return;
    }

    if (activeTool === 'draw') {
      setActiveStroke([pt]);
      return;
    }

    if (activeTool === 'highlight' || activeTool === 'redact') {
      setDragStart(pt);
      setDragCurrent(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRelPct(e.clientX, e.clientY);
    if (activeTool === 'draw' && activeStroke) {
      setActiveStroke((prev) => (prev ? [...prev, pt] : [pt]));
    } else if ((activeTool === 'highlight' || activeTool === 'redact') && dragStart) {
      setDragCurrent(pt);
    }
  };

  const handlePointerUp = () => {
    if (activeTool === 'draw' && activeStroke && activeStroke.length >= 2) {
      addOverlay({
        id: `draw-${Date.now()}`,
        type: 'draw',
        pageNumber: currentPage,
        points: activeStroke,
        color: options.defaultTextColor || '#dc2626',
        strokeWidth: 2.5,
      });
    } else if ((activeTool === 'highlight' || activeTool === 'redact') && dragStart && dragCurrent) {
      const xPct = Math.min(dragStart.xPct, dragCurrent.xPct);
      const yPct = Math.min(dragStart.yPct, dragCurrent.yPct);
      const widthPct = Math.max(4, Math.abs(dragCurrent.xPct - dragStart.xPct));
      const heightPct = Math.max(2.5, Math.abs(dragCurrent.yPct - dragStart.yPct));
      addOverlay({
        id: `${activeTool}-${Date.now()}`,
        type: activeTool,
        pageNumber: currentPage,
        xPct,
        yPct,
        widthPct,
        heightPct,
        color: activeTool === 'redact' ? '#000000' : options.defaultHighlightColor || '#facc15',
        opacity: activeTool === 'highlight' ? 0.35 : 1,
      });
    }
    setActiveStroke(null);
    setDragStart(null);
    setDragCurrent(null);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const imgFile = e.target.files?.[0];
    if (!imgFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      addOverlay({
        id: `img-${Date.now()}`,
        type: 'image',
        pageNumber: currentPage,
        xPct: 20,
        yPct: 20,
        widthPct: 28,
        heightPct: 18,
        dataUrl,
      });
    };
    reader.readAsDataURL(imgFile);
    e.target.value = '';
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 bg-white rounded-2xl border border-slate-200 min-h-[400px]">
        <Loader2 size={32} className="text-brand-600 animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-700">Loading Document Editor...</p>
      </div>
    );
  }

  // =========================================================================
  // WORD (.DOCX) STRUCTURED BLOCK EDITOR
  // =========================================================================
  if (isDocx) {
    const blocks = options.docxBlocks || [];

    const updateBlock = (id: string, patch: Partial<EditableDocxBlock>) => {
      setOptions((prev) => ({
        ...prev,
        docxBlocks: (prev.docxBlocks || []).map((b) =>
          b.id === id ? ({ ...b, ...patch } as EditableDocxBlock) : b
        ),
      }));
    };

    const moveBlock = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= blocks.length) return;
      const copy = [...blocks];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      setOptions((prev) => ({ ...prev, docxBlocks: copy }));
    };

    const deleteBlock = (id: string) => {
      if (blocks.length <= 1) return;
      setOptions((prev) => ({
        ...prev,
        docxBlocks: (prev.docxBlocks || []).filter((b) => b.id !== id),
      }));
    };

    const addBlock = (kind: 'paragraph' | 'heading1' | 'heading2' | 'bullet') => {
      setOptions((prev) => ({
        ...prev,
        docxBlocks: [
          ...(prev.docxBlocks || []),
          {
            id: `blk-${Date.now()}`,
            kind,
            text: kind.startsWith('heading') ? 'New Section Heading' : 'New editable paragraph...',
            bold: kind.startsWith('heading'),
          },
        ],
      }));
    };

    return (
      <div className="space-y-4">
        {/* Header Bar */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <FileText size={18} />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">{file.name}</p>
              <p className="text-xs text-slate-500">
                {formatBytes(file.size)} • {blocks.length} editable blocks
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => addBlock('heading1')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-brand-400 flex items-center gap-1"
            >
              <Plus size={13} /> Heading
            </button>
            <button
              type="button"
              onClick={() => addBlock('paragraph')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-brand-400 flex items-center gap-1"
            >
              <Plus size={13} /> Paragraph
            </button>
            <button
              type="button"
              onClick={() => addBlock('bullet')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-brand-400 flex items-center gap-1"
            >
              <Plus size={13} /> Bullet
            </button>
            <button
              type="button"
              onClick={onReset}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              title="Change file"
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </div>

        {/* Editable Blocks Canvas */}
        <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
          {blocks.map((blk, idx) => (
            <div
              key={blk.id}
              className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                {blk.kind === 'table' ? (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                    Editable Table ({blk.rows.length} rows)
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={blk.kind}
                      onChange={(e) =>
                        updateBlock(blk.id, { kind: e.target.value as any })
                      }
                      className="text-xs font-semibold border border-slate-200 rounded-md px-2 py-1 bg-slate-50"
                    >
                      <option value="paragraph">Paragraph</option>
                      <option value="heading1">Heading 1</option>
                      <option value="heading2">Heading 2</option>
                      <option value="heading3">Heading 3</option>
                      <option value="bullet">Bullet Point</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => updateBlock(blk.id, { bold: !blk.bold })}
                      className={`px-2 py-1 rounded text-xs font-bold border ${
                        blk.bold
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBlock(blk.id, { italic: !blk.italic })}
                      className={`px-2 py-1 rounded text-xs italic font-semibold border ${
                        blk.italic
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      I
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveBlock(idx, -1)}
                    className="p-1 text-slate-400 hover:text-slate-700"
                    title="Move up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBlock(idx, 1)}
                    className="p-1 text-slate-400 hover:text-slate-700"
                    title="Move down"
                  >
                    <ArrowDown size={14} />
                  </button>
                  {blocks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteBlock(blk.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Delete block"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {blk.kind === 'table' ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <tbody>
                      {blk.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="border border-slate-200 p-1">
                              <input
                                type="text"
                                value={cell}
                                onChange={(e) => {
                                  const nextRows = blk.rows.map((r, ri) =>
                                    ri === rIdx
                                      ? r.map((c, ci) => (ci === cIdx ? e.target.value : c))
                                      : r
                                  );
                                  updateBlock(blk.id, { rows: nextRows });
                                }}
                                className={`w-full px-1.5 py-1 rounded focus:outline-none focus:bg-brand-50/40 ${
                                  rIdx === 0 ? 'font-bold text-slate-900' : 'text-slate-700'
                                }`}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <textarea
                  rows={blk.kind.startsWith('heading') ? 1 : 2}
                  value={blk.text}
                  onChange={(e) => updateBlock(blk.id, { text: e.target.value })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 ${
                    blk.kind === 'heading1'
                      ? 'text-base font-bold text-slate-900'
                      : blk.kind === 'heading2'
                      ? 'text-sm font-bold text-slate-800'
                      : 'text-xs text-slate-700'
                  } ${blk.bold ? 'font-bold' : ''} ${blk.italic ? 'italic' : ''}`}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // PDF VISUAL CANVAS & INLINE TEXT EDITOR
  // =========================================================================
  const pageOverlays = (options.overlays || []).filter((o) => o.pageNumber === currentPage);
  const selectedOverlay = pageOverlays.find((o) => o.id === selectedOverlayId) || null;
  const pageRotation = options.pageRotations?.[currentPage] || 0;
  const isDeleted = (options.deletedPages || []).includes(currentPage);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'select', label: 'Edit Text', icon: MousePointer },
              { id: 'text', label: 'Add Text', icon: Type },
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
              { id: 'redact', label: 'Redact', icon: Square },
              { id: 'draw', label: 'Draw', icon: PenTool },
            ] as { id: PdfOverlayTool; label: string; icon: any }[]
          ).map((t) => {
            const IconCmp = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-brand-300'
                }`}
              >
                <IconCmp size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:border-brand-300 flex items-center gap-1.5"
          >
            <ImagePlus size={13} />
            <span>Image</span>
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleImageUpload}
            className="hidden"
          />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setOptions((prev) => ({
                ...prev,
                pageRotations: {
                  ...(prev.pageRotations || {}),
                  [currentPage]: ((prev.pageRotations?.[currentPage] || 0) + 90) % 360,
                },
              }))
            }
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-brand-600"
            title="Rotate current page +90°"
          >
            <RotateCw size={14} />
          </button>
          {totalPages > 1 && (
            <button
              type="button"
              onClick={() =>
                setOptions((prev) => {
                  const cur = prev.deletedPages || [];
                  const next = cur.includes(currentPage)
                    ? cur.filter((p) => p !== currentPage)
                    : [...cur, currentPage];
                  return { ...prev, deletedPages: next };
                })
              }
              className={`p-1.5 rounded-lg border ${
                isDeleted
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-rose-600'
              }`}
              title={isDeleted ? 'Restore page' : 'Mark page for deletion'}
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={handleUndo}
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
            title="Undo last annotation"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={onReset}
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800"
            title="Change file"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Mode Hint & Page Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
        <span>
          {activeTool === 'select' && 'Click any highlighted existing text line to edit it, or click an added annotation.'}
          {activeTool === 'text' && 'Click anywhere on the page to place a new text box.'}
          {activeTool === 'highlight' && 'Click and drag on the page to add a highlight region.'}
          {activeTool === 'redact' && 'Click and drag on the page to redact/mask content.'}
          {activeTool === 'draw' && 'Click and drag to draw freehand ink on the page.'}
        </span>

        <div className="flex items-center gap-2 font-semibold text-slate-700">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="p-1 rounded border border-slate-200 disabled:opacity-40"
          >
            <ChevronLeft size={14} />
          </button>
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="p-1 rounded border border-slate-200 disabled:opacity-40"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Selected Element Quick Inspector */}
      {selectedOverlay && (
        <div className="p-3 rounded-xl bg-brand-50/70 border border-brand-200 flex flex-wrap items-center gap-3 text-xs">
          {selectedOverlay.type === 'text' && (
            <>
              <input
                type="text"
                value={selectedOverlay.text}
                onChange={(e) => updateOverlay(selectedOverlay.id, { text: e.target.value })}
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-brand-300 bg-white text-slate-900 font-medium"
              />
              <label className="flex items-center gap-1 font-semibold text-slate-700">
                Size:
                <input
                  type="number"
                  min={8}
                  max={48}
                  value={selectedOverlay.fontSize}
                  onChange={(e) =>
                    updateOverlay(selectedOverlay.id, { fontSize: Number(e.target.value) || 12 })
                  }
                  className="w-14 px-1.5 py-1 rounded border border-slate-300 bg-white"
                />
              </label>
              <label className="flex items-center gap-1 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedOverlay.bold ?? false}
                  onChange={(e) => updateOverlay(selectedOverlay.id, { bold: e.target.checked })}
                />
                Bold
              </label>
              <label className="flex items-center gap-1 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedOverlay.whiteoutBg ?? false}
                  onChange={(e) =>
                    updateOverlay(selectedOverlay.id, { whiteoutBg: e.target.checked })
                  }
                />
                Mask behind
              </label>
            </>
          )}
          {selectedOverlay.type !== 'text' && (
            <span className="font-semibold text-brand-900 capitalize">
              Selected {selectedOverlay.type} annotation
            </span>
          )}
          <button
            type="button"
            onClick={() => removeOverlay(selectedOverlay.id)}
            className="ml-auto px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 flex items-center gap-1"
          >
            <Trash2 size={12} /> Remove
          </button>
        </div>
      )}

      {/* Interactive PDF Canvas Stage */}
      <div className="bg-slate-200/70 rounded-2xl p-4 flex justify-center overflow-auto max-h-[640px] border border-slate-200">
        <div
          ref={canvasWrapRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ transform: `rotate(${pageRotation}deg)` }}
          className={`relative inline-block shadow-lg bg-white select-none transition-transform ${
            activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
          } ${isDeleted ? 'opacity-40 grayscale' : ''}`}
        >
          {pagePreviewUrl && (
            <img
              src={pagePreviewUrl}
              alt={`PDF Page ${currentPage}`}
              draggable={false}
              className="max-w-full h-auto block pointer-events-none"
            />
          )}

          {/* Clickable Detected PDF Text Lines (when in 'select' mode) */}
          {activeTool === 'select' &&
            detectedBlocks.map((blk) => (
              <button
                key={blk.id}
                type="button"
                title={`Click to edit: "${blk.text}"`}
                onClick={(e) => {
                  e.stopPropagation();
                  addOverlay({
                    id: `edit-${blk.id}-${Date.now()}`,
                    type: 'text',
                    pageNumber: currentPage,
                    xPct: blk.xPct,
                    yPct: blk.yPct,
                    text: blk.text,
                    fontSize: blk.fontSize,
                    color: '#0f172a',
                    whiteoutBg: true,
                    maskWidthPct: blk.widthPct + 1.5,
                    maskHeightPct: blk.heightPct + 0.5,
                  });
                }}
                style={{
                  left: `${blk.xPct}%`,
                  top: `${blk.yPct}%`,
                  width: `${blk.widthPct}%`,
                  height: `${blk.heightPct}%`,
                }}
                className="absolute border border-transparent hover:border-brand-500 hover:bg-brand-500/10 rounded-xs transition-colors"
              />
            ))}

          {/* Placed Overlays */}
          {pageOverlays.map((el) => {
            const isSel = el.id === selectedOverlayId;
            if (el.type === 'highlight' || el.type === 'redact') {
              return (
                <div
                  key={el.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedOverlayId(el.id);
                  }}
                  style={{
                    left: `${el.xPct}%`,
                    top: `${el.yPct}%`,
                    width: `${el.widthPct}%`,
                    height: `${el.heightPct}%`,
                    backgroundColor: el.color,
                    opacity: el.type === 'redact' ? 1 : el.opacity ?? 0.35,
                  }}
                  className={`absolute cursor-pointer ${
                    isSel ? 'ring-2 ring-brand-600' : ''
                  }`}
                />
              );
            }
            if (el.type === 'text') {
              return (
                <div
                  key={el.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedOverlayId(el.id);
                  }}
                  style={{
                    left: `${el.xPct}%`,
                    top: `${el.yPct}%`,
                    fontSize: `${Math.max(10, el.fontSize)}px`,
                    color: el.color,
                    fontWeight: el.bold ? 700 : 400,
                    backgroundColor: el.whiteoutBg ? '#ffffff' : 'transparent',
                    minWidth: el.maskWidthPct ? `${el.maskWidthPct}%` : undefined,
                  }}
                  className={`absolute px-1 leading-tight cursor-pointer whitespace-pre-wrap ${
                    isSel ? 'ring-2 ring-brand-600 rounded' : 'hover:ring-1 hover:ring-brand-400'
                  }`}
                >
                  {el.text}
                </div>
              );
            }
            if (el.type === 'image') {
              return (
                <img
                  key={el.id}
                  src={el.dataUrl}
                  alt="Inserted graphic"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedOverlayId(el.id);
                  }}
                  style={{
                    left: `${el.xPct}%`,
                    top: `${el.yPct}%`,
                    width: `${el.widthPct}%`,
                    height: `${el.heightPct}%`,
                  }}
                  className={`absolute object-contain cursor-pointer ${
                    isSel ? 'ring-2 ring-brand-600' : ''
                  }`}
                />
              );
            }
            return null;
          })}

          {/* SVG Layer for Freehand Draw Strokes */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {pageOverlays
              .filter((o): o is Extract<PdfOverlayElement, { type: 'draw' }> => o.type === 'draw')
              .map((stroke) => (
                <polyline
                  key={stroke.id}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={0.5}
                  points={stroke.points.map((p) => `${p.xPct},${p.yPct}`).join(' ')}
                />
              ))}
            {activeStroke && activeStroke.length >= 2 && (
              <polyline
                fill="none"
                stroke={options.defaultTextColor || '#dc2626'}
                strokeWidth={0.5}
                points={activeStroke.map((p) => `${p.xPct},${p.yPct}`).join(' ')}
              />
            )}
          </svg>

          {/* Live Drag Box Preview */}
          {dragStart && dragCurrent && (
            <div
              style={{
                left: `${Math.min(dragStart.xPct, dragCurrent.xPct)}%`,
                top: `${Math.min(dragStart.yPct, dragCurrent.yPct)}%`,
                width: `${Math.abs(dragCurrent.xPct - dragStart.xPct)}%`,
                height: `${Math.abs(dragCurrent.yPct - dragStart.yPct)}%`,
                backgroundColor:
                  activeTool === 'redact'
                    ? '#000000'
                    : options.defaultHighlightColor || '#facc15',
                opacity: activeTool === 'redact' ? 0.85 : 0.4,
              }}
              className="absolute pointer-events-none border border-brand-600"
            />
          )}
        </div>
      </div>
    </div>
  );
};
