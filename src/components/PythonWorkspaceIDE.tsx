import React, { useEffect, useRef, useState } from 'react';
import 'prismjs/themes/prism-tomorrow.css';
import {
  ensurePrismLanguages,
  escapeHtmlForCode,
  getPrismInstance,
} from '../utils/prismPython';
import {
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FolderGit2,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { downloadAsNotebook, type SkillProjectFileItem } from '../utils/coursesApi';

const PYODIDE_CDN_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

declare global {
  interface Window {
    loadPyodide?: (config: { indexURL: string }) => Promise<any>;
    __abhiyantraPyodide?: Promise<any>;
  }
}

async function getPyodideInstance(): Promise<any> {
  if (window.__abhiyantraPyodide) {
    return window.__abhiyantraPyodide;
  }

  window.__abhiyantraPyodide = (async () => {
    if (!window.loadPyodide) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${PYODIDE_CDN_BASE}pyodide.js`;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Python WebAssembly runtime from CDN.'));
        document.head.appendChild(script);
      });
    }
    if (!window.loadPyodide) {
      throw new Error('Pyodide runtime failed to initialize.');
    }
    return window.loadPyodide({ indexURL: PYODIDE_CDN_BASE });
  })();

  try {
    return await window.__abhiyantraPyodide;
  } catch (err) {
    window.__abhiyantraPyodide = undefined;
    throw err;
  }
}

interface PythonWorkspaceIDEProps {
  title: string;
  files: SkillProjectFileItem[];
  onFilesChange: (files: SkillProjectFileItem[]) => void;
  onSaveCloud?: (files: SkillProjectFileItem[]) => Promise<void> | void;
  savingCloud?: boolean;
  hasUnsavedChanges?: boolean;
  onSyncGithub?: (files: SkillProjectFileItem[]) => Promise<void> | void;
  syncingGithub?: boolean;
  githubStatusText?: string | null;
  onResetStarter?: () => void;
  colabUrl?: string | null;
  canSaveCloud?: boolean;
  extraActionButton?: React.ReactNode;
}

export const PythonWorkspaceIDE: React.FC<PythonWorkspaceIDEProps> = ({
  title,
  files,
  onFilesChange,
  onSaveCloud,
  savingCloud = false,
  hasUnsavedChanges = false,
  onSyncGithub,
  syncingGithub = false,
  githubStatusText,
  onResetStarter,
  colabUrl,
  canSaveCloud = true,
  extraActionButton,
}) => {
  const safeFiles =
    files.length > 0 ? files : [{ path: 'main.py', content: 'print("Hello Abhiyantra!")\n' }];
  const [activePath, setActivePath] = useState<string>(safeFiles[0].path);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFileInput, setShowNewFileInput] = useState(false);

  const [runtimeStatus, setRuntimeStatus] = useState<'idle' | 'loading' | 'running'>('idle');
  const [prismReady, setPrismReady] = useState(false);
  const [stdout, setStdout] = useState<string>('');
  const [stderr, setStderr] = useState<string>('');
  const [plotImages, setPlotImages] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void ensurePrismLanguages().then(() => {
      if (active) setPrismReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const currentFile = safeFiles.find((f) => f.path === activePath) || safeFiles[0];

  useEffect(() => {
    if (!safeFiles.some((f) => f.path === activePath)) {
      setActivePath(safeFiles[0].path);
    }
  }, [safeFiles, activePath]);

  const handleCodeChange = (nextContent: string) => {
    const updated = safeFiles.map((f) =>
      f.path === currentFile.path ? { ...f, content: nextContent } : f
    );
    onFilesChange(updated);
  };

  const handleAddFile = () => {
    const cleaned = newFileName
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\.+/g, '');
    if (!cleaned) return;
    if (safeFiles.some((f) => f.path === cleaned)) {
      setActivePath(cleaned);
      setShowNewFileInput(false);
      setNewFileName('');
      return;
    }
    const updated = [...safeFiles, { path: cleaned, content: cleaned.endsWith('.py') ? '# New module\n' : '' }];
    onFilesChange(updated);
    setActivePath(cleaned);
    setNewFileName('');
    setShowNewFileInput(false);
  };

  const handleDeleteFile = (pathToDelete: string) => {
    if (safeFiles.length <= 1) return;
    const updated = safeFiles.filter((f) => f.path !== pathToDelete);
    onFilesChange(updated);
    if (activePath === pathToDelete && updated[0]) {
      setActivePath(updated[0].path);
    }
  };

  const handleImportLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 180_000) {
      setStderr('Imported file is larger than 180 KB limit.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const existing = safeFiles.some((f) => f.path === file.name);
      const updated = existing
        ? safeFiles.map((f) => (f.path === file.name ? { ...f, content } : f))
        : [...safeFiles, { path: file.name, content }];
      onFilesChange(updated);
      setActivePath(file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadCurrentFile = () => {
    const blob = new Blob([currentFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.path.split('/').pop() || 'code.py';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunPython = async () => {
    const entryFile = currentFile.path.endsWith('.py')
      ? currentFile
      : safeFiles.find((f) => f.path.endsWith('.py')) || currentFile;

    setRuntimeStatus('loading');
    setStdout('');
    setStderr('');
    setPlotImages([]);

    try {
      const pyodide = await getPyodideInstance();
      setRuntimeStatus('running');

      // Ensure parent folders & write all workspace files into Pyodide virtual FS
      for (const f of safeFiles) {
        const dirParts = f.path.split('/').slice(0, -1);
        let acc = '';
        for (const d of dirParts) {
          acc = acc ? `${acc}/${d}` : d;
          try {
            pyodide.FS.mkdir(acc);
          } catch {
            // Directory may already exist
          }
        }
        pyodide.FS.writeFile(f.path, f.content, { encoding: 'utf8' });
      }

      // Auto-load imported packages (numpy, pandas, matplotlib, scipy, scikit-learn)
      await pyodide.loadPackagesFromImports(entryFile.content);

      const capturedPlots: string[] = [];
      (window as any).__abhiyantraPushPlot = (b64: string) => {
        capturedPlots.push(`data:image/png;base64,${b64}`);
      };

      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];
      pyodide.setStdout({
        batched: (text: string) => stdoutChunks.push(text),
      });
      pyodide.setStderr({
        batched: (text: string) => stderrChunks.push(text),
      });

      // Hook matplotlib plt.show() if matplotlib is used
      await pyodide.runPythonAsync(`
import sys, os
if '.' not in sys.path:
    sys.path.insert(0, '.')
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import io, base64, js
    def _abhiyantra_show(*args, **kwargs):
        buf = io.BytesIO()
        plt.savefig(buf, format='png', dpi=120, bbox_inches='tight')
        buf.seek(0)
        js.__abhiyantraPushPlot(base64.b64encode(buf.read()).decode('utf-8'))
        plt.close('all')
    plt.show = _abhiyantra_show
except Exception:
    pass
`);

      await pyodide.runPythonAsync(entryFile.content);

      setStdout(stdoutChunks.join('\n') || (capturedPlots.length === 0 ? '(Program finished with no console output)' : ''));
      setStderr(stderrChunks.join('\n'));
      setPlotImages(capturedPlots);
    } catch (err: any) {
      setStderr(err?.message || String(err));
    } finally {
      setRuntimeStatus('idle');
    }
  };

  const syncEditorScroll = () => {
    if (textareaRef.current && preRef.current) {
      preRef.current.scrollTop = textareaRef.current.scrollTop;
      preRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (canSaveCloud && onSaveCloud) void onSaveCloud(safeFiles);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleRunPython();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${target.value.slice(0, start)}    ${target.value.slice(end)}`;
      handleCodeChange(updated);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 4;
          textareaRef.current.selectionEnd = start + 4;
        }
      });
    }
  };

  const langKey = currentFile.path.endsWith('.md') ? 'markdown' : 'python';
  const Prism = getPrismInstance();
  const grammar = prismReady ? Prism.languages[langKey] : Prism.languages[langKey];
  const highlightedHtml = grammar
    ? Prism.highlight(currentFile.content || ' ', grammar, langKey)
    : escapeHtmlForCode(currentFile.content || ' ');
  const lineCount = Math.max(1, currentFile.content.split('\n').length);

  return (
    <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden flex flex-col">
      {/* Top Action Bar */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs sm:text-sm font-extrabold text-white truncate">{title}</span>
          {hasUnsavedChanges && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
              Unsaved
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleRunPython()}
            disabled={runtimeStatus !== 'idle'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
            title="Run Python (Ctrl+Enter)"
          >
            {runtimeStatus === 'idle' ? (
              <Play className="w-3.5 h-3.5" />
            ) : (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            )}
            <span>
              {runtimeStatus === 'loading'
                ? 'Loading Python...'
                : runtimeStatus === 'running'
                ? 'Running...'
                : 'Run'}
            </span>
          </button>

          {canSaveCloud && onSaveCloud && (
            <button
              type="button"
              onClick={() => void onSaveCloud(safeFiles)}
              disabled={savingCloud}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
              title="Save files to Cloud (Ctrl+S)"
            >
              {savingCloud ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savingCloud ? 'Saving...' : 'Save'}</span>
            </button>
          )}

          {onSyncGithub && (
            <button
              type="button"
              onClick={() => void onSyncGithub(safeFiles)}
              disabled={syncingGithub}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              {syncingGithub ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderGit2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{syncingGithub ? 'Syncing...' : 'Sync GitHub'}</span>
            </button>
          )}

          {extraActionButton}

          {onResetStarter && (
            <button
              type="button"
              onClick={onResetStarter}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
              title="Reset to lesson starter code"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => downloadAsNotebook(title, safeFiles)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
            title="Download as Jupyter Notebook (.ipynb)"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">.ipynb</span>
          </button>

          {colabUrl && /^https?:\/\//i.test(colabUrl.trim()) && (
            <a
              href={colabUrl.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-bold transition"
            >
              <span>Colab</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {githubStatusText && (
        <div className="px-4 py-1.5 bg-slate-900/90 border-b border-slate-800 text-[11px] text-emerald-300 flex items-center gap-2">
          <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{githubStatusText}</span>
        </div>
      )}

      {/* Main Split: File Explorer + Code Editor */}
      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[340px]">
        {/* File Tree Sidebar */}
        <div className="bg-slate-900/70 border-b md:border-b-0 md:border-r border-slate-800 p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-1 px-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Files ({safeFiles.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="Import .py / .csv / .txt file"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewFileInput((v) => !v)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="New file"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownloadCurrentFile}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="Download current file"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              ref={uploadInputRef}
              type="file"
              accept=".py,.txt,.csv,.json,.md"
              onChange={handleImportLocalFile}
              className="hidden"
            />
          </div>

          {showNewFileInput && (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddFile();
                }}
                placeholder="utils.py"
                className="w-full min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleAddFile}
                className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Add
              </button>
            </div>
          )}

          <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto max-h-40 md:max-h-72 no-scrollbar">
            {safeFiles.map((f) => {
              const active = f.path === currentFile.path;
              return (
                <div
                  key={f.path}
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-xs font-mono transition shrink-0 md:shrink cursor-pointer ${
                    active
                      ? 'bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 font-bold'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                  }`}
                  onClick={() => setActivePath(f.path)}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                    <span className="truncate max-w-[130px]">{f.path}</span>
                  </div>
                  {safeFiles.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(f.path);
                      }}
                      className="p-0.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                      title="Delete file"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Code Editor Overlay (Line numbers + Prism highlight + Transparent textarea) */}
        <div className="relative flex bg-[#2d2d2d] min-h-[280px] sm:min-h-[320px] font-mono text-xs sm:text-[13px] leading-6 overflow-hidden">
          {/* Line Numbers */}
          <div className="select-none py-3 px-2.5 text-right text-slate-500 bg-[#252526] border-r border-slate-700/60 min-w-[38px]">
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          <div className="relative flex-1 min-w-0 overflow-hidden">
            <pre
              ref={preRef}
              aria-hidden="true"
              className="m-0 p-3 font-mono text-xs sm:text-[13px] leading-6 whitespace-pre overflow-hidden pointer-events-none h-full text-slate-100"
              style={{ tabSize: 4 }}
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
            <textarea
              ref={textareaRef}
              value={currentFile.content}
              onChange={(e) => handleCodeChange(e.target.value)}
              onScroll={syncEditorScroll}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label={`Code editor for ${currentFile.path}`}
              className="absolute inset-0 w-full h-full m-0 p-3 font-mono text-xs sm:text-[13px] leading-6 bg-transparent text-transparent caret-white resize-none focus:outline-none overflow-auto whitespace-pre"
              style={{ tabSize: 4 }}
            />
          </div>
        </div>
      </div>

      {/* Console Output + Matplotlib Plots */}
      <div className="bg-slate-950 border-t border-slate-800 p-3 sm:p-4 space-y-2 max-h-72 overflow-y-auto">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>Output Console (Pyodide WebAssembly Python)</span>
          {(stdout || stderr || plotImages.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setStdout('');
                setStderr('');
                setPlotImages([]);
              }}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {!stdout && !stderr && plotImages.length === 0 && runtimeStatus === 'idle' && (
          <p className="text-xs text-slate-500 font-mono">
            Click <strong>Run</strong> (or press Ctrl+Enter) to execute Python directly in your browser.
          </p>
        )}

        {stdout && (
          <pre className="text-xs font-mono text-emerald-300 whitespace-pre-wrap break-words bg-slate-900/70 p-2.5 rounded-xl border border-slate-800">
            {stdout}
          </pre>
        )}

        {stderr && (
          <pre className="text-xs font-mono text-rose-300 whitespace-pre-wrap break-words bg-rose-950/40 p-2.5 rounded-xl border border-rose-900/50">
            {stderr}
          </pre>
        )}

        {plotImages.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {plotImages.map((src, idx) => (
              <div key={idx} className="bg-white rounded-xl p-2 border border-slate-700">
                <img src={src} alt={`Python output plot ${idx + 1}`} className="w-full h-auto rounded-lg" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
