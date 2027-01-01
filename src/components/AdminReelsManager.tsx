import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  GripVertical,
  Loader2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  createPyqReelApi,
  deletePyqReelApi,
  fetchAdminManageReelsApi,
  fetchYoutubeReelMetaApi,
  reorderPyqReelsApi,
  updatePyqReelApi,
} from '../utils/api';
import { formatReelExamLabel } from '../utils/reels';
import type { PyqReelAdminItem, PyqReelLinkableTest } from '../types';

const EXAM_OPTIONS = [
  { value: 'JEE_MAIN', label: 'JEE Main' },
  { value: 'JEE_ADVANCED', label: 'JEE Advanced' },
  { value: 'GATE', label: 'GATE' },
  { value: 'IIT_JAM', label: 'IIT JAM' },
  { value: 'CLASS_12', label: 'Class 12' },
  { value: 'CLASS_10', label: 'Class 10' },
];

function extractClientYtId(raw: string): string | null {
  const s = (raw || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtube\.com\/(?:shorts|watch\?[^#]*v=|embed|live)|youtu\.be)\/?([a-zA-Z0-9_-]{11})/i);
  if (m?.[1]) return m[1];
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
  } catch {
    // ignore
  }
  return null;
}

function quickSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

interface AdminReelsManagerProps {
  onCountChange?: (count: number) => void;
}

export const AdminReelsManager: React.FC<AdminReelsManagerProps> = ({ onCountChange }) => {
  const [reels, setReels] = useState<PyqReelAdminItem[]>([]);
  const [linkableTests, setLinkableTests] = useState<PyqReelLinkableTest[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [exam, setExam] = useState('JEE_MAIN');
  const [yearLabel, setYearLabel] = useState('');
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [linkedTestId, setLinkedTestId] = useState('');
  const [testSearch, setTestSearch] = useState('');
  const [notesUrl, setNotesUrl] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{ id: string; title: string; slug: string } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminManageReelsApi();
      const loadedReels = data.reels || [];
      setReels(loadedReels);
      setLinkableTests(data.linkableTests || []);
      onCountChange?.(loadedReels.length);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to load Reels Feed manager.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const previewVideoId = useMemo(() => extractClientYtId(youtubeUrl), [youtubeUrl]);

  // Live local duplicate-YouTube-ID check whenever URL changes
  const localDuplicateMatch = useMemo(() => {
    if (!previewVideoId) return null;
    return reels.find((r) => r.youtubeVideoId === previewVideoId && r.id !== editingId) || null;
  }, [previewVideoId, reels, editingId]);

  const activeDupWarning = duplicateWarning || (localDuplicateMatch ? { id: localDuplicateMatch.id, title: localDuplicateMatch.title, slug: localDuplicateMatch.slug } : null);

  const filteredTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    if (!q) return linkableTests;
    return linkableTests.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q) ||
        t.examCategory.toLowerCase().includes(q)
    );
  }, [linkableTests, testSearch]);

  const selectedTestObj = useMemo(
    () => linkableTests.find((t) => t.id === linkedTestId) || null,
    [linkableTests, linkedTestId]
  );

  const resetForm = () => {
    setEditingId(null);
    setYoutubeUrl('');
    setTitle('');
    setSlug('');
    setSlugTouched(false);
    setExam('JEE_MAIN');
    setYearLabel('');
    setSubject('');
    setChapter('');
    setLinkedTestId('');
    setNotesUrl('');
    setIsPinned(false);
    setIsActive(true);
    setAllowDuplicate(false);
    setDuplicateWarning(null);
    setFormError(null);
  };

  const handleLoadForEdit = (r: PyqReelAdminItem) => {
    setEditingId(r.id);
    setYoutubeUrl(r.youtubeUrl);
    setTitle(r.title);
    setSlug(r.slug);
    setSlugTouched(true);
    setExam(r.exam);
    setYearLabel(r.yearLabel || '');
    setSubject(r.subject || '');
    setChapter(r.chapter || '');
    setLinkedTestId(r.linkedTestId || '');
    setNotesUrl(r.notesUrl || '');
    setIsPinned(Boolean(r.isPinned));
    setIsActive(Boolean(r.isActive));
    setAllowDuplicate(false);
    setDuplicateWarning(null);
    setFormError(null);
    setFormSuccess(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFetchYoutubeMeta = async () => {
    if (!youtubeUrl.trim()) return;
    setFetchingMeta(true);
    setFormError(null);
    try {
      const meta = await fetchYoutubeReelMetaApi(youtubeUrl.trim());
      if (meta.title && !title.trim()) {
        setTitle(meta.title);
        if (!slugTouched) setSlug(quickSlug(`${exam}-${yearLabel}-${meta.title}`));
      }
      setDuplicateWarning(meta.duplicateWarning && meta.duplicateWarning.id !== editingId ? meta.duplicateWarning : null);
    } catch (err: any) {
      setFormError(err?.message || 'Could not validate YouTube URL.');
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched && !editingId) {
      setSlug(quickSlug(`${exam}-${yearLabel}-${val}`));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    setSaving(true);
    try {
      const payload = {
        youtubeUrl: youtubeUrl.trim(),
        title: title.trim(),
        exam,
        yearLabel: yearLabel.trim() || null,
        subject: subject.trim() || null,
        chapter: chapter.trim() || null,
        linkedTestId: linkedTestId || null,
        notesUrl: notesUrl.trim() || null,
        isPinned,
        isActive,
        slug: slug.trim() || undefined,
        allowDuplicate,
      };
      if (editingId) {
        await updatePyqReelApi(editingId, payload);
        setFormSuccess('PYQ Reel updated & published live!');
      } else {
        await createPyqReelApi(payload);
        setFormSuccess('PYQ Reel added & live on /reels!');
      }
      resetForm();
      await loadData();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_YOUTUBE_VIDEO') {
        setDuplicateWarning(err.duplicate || null);
      }
      setFormError(err?.message || 'Failed to save PYQ Reel.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= reels.length) return;
    const copy = reels.slice();
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    setReels(copy);
    setReordering(true);
    try {
      await reorderPyqReelsApi(copy.map((r) => r.id));
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save order.');
      await loadData();
    } finally {
      setReordering(false);
    }
  };

  const handleDropReorder = async (dropIdx: number) => {
    if (dragIndex === null || dragIndex === dropIdx) {
      setDragIndex(null);
      return;
    }
    const copy = reels.slice();
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(dropIdx, 0, moved);
    setDragIndex(null);
    setReels(copy);
    setReordering(true);
    try {
      await reorderPyqReelsApi(copy.map((r) => r.id));
    } catch (err: any) {
      setFormError(err?.message || 'Failed to reorder reels.');
      await loadData();
    } finally {
      setReordering(false);
    }
  };

  const handleTogglePin = async (r: PyqReelAdminItem) => {
    setFormError(null);
    try {
      await updatePyqReelApi(r.id, { isPinned: !r.isPinned });
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update pin state.');
    }
  };

  const handleToggleActive = async (r: PyqReelAdminItem) => {
    setFormError(null);
    try {
      await updatePyqReelApi(r.id, { isActive: !r.isActive });
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update visibility.');
    }
  };

  const handleDelete = async (r: PyqReelAdminItem) => {
    if (!window.confirm(`Delete PYQ Reel "${r.title}" permanently?`)) return;
    try {
      await deletePyqReelApi(r.id);
      if (editingId === r.id) resetForm();
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to delete reel.');
    }
  };

  const totalViews = reels.reduce((acc, r) => acc + (r.stats?.views || 0), 0);
  const totalTestClicks = reels.reduce((acc, r) => acc + (r.stats?.testClicks || 0), 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Total Reels</p>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">{reels.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Active / Pinned</p>
          <p className="text-xl sm:text-2xl font-black text-indigo-700 mt-0.5">
            {reels.filter((r) => r.isActive).length} / {reels.filter((r) => r.isPinned).length}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Total Reel Views</p>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">{totalViews.toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Test CTA Clicks</p>
          <p className="text-xl sm:text-2xl font-black text-emerald-700 mt-0.5">
            {totalTestClicks.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Add / Edit Reel Form + Live Card Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white rounded-2xl border border-rose-200 shadow-sm p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <Film className="w-4 h-4 text-rose-600" />
                <span>{editingId ? 'Edit PYQ Reel Entry' : 'Add New PYQ Reel (YouTube Short)'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Link each PYQ Short to an official Chapter Test &amp; Revision Notes — zero code needed.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
              <Link
                to="/reels?view=student"
                target="_blank"
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1"
              >
                <span>Preview Feed</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {/* YouTube Short URL + Fetch Preview */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              YouTube Short URL or 11-Char Video ID *
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={youtubeUrl}
                onChange={(e) => {
                  setYoutubeUrl(e.target.value);
                  setAllowDuplicate(false);
                }}
                placeholder="https://youtube.com/shorts/abcdefghijk or 11-char ID"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                disabled={fetchingMeta || !youtubeUrl.trim()}
                onClick={() => void handleFetchYoutubeMeta()}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {fetchingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Fetch Info</span>
              </button>
            </div>
          </div>

          {/* Duplicate YouTube ID Warning */}
          {activeDupWarning && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Duplicate YouTube Video Detected</p>
                  <p className="text-[11px] text-amber-800">
                    Already used in <strong>{activeDupWarning.title}</strong> ({activeDupWarning.slug}).
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-black cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-amber-600"
                />
                <span>Allow duplicate save</span>
              </label>
            </div>
          )}

          {/* Title + Slug */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                Chapter / PYQ Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Matrices — Cayley-Hamilton Theorem PYQ"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                Share URL Slug (/reels?video=...)
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="jee-2022-matrices-cayley-hamilton"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-indigo-700 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Exam + Year/Shift + Subject + Chapter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">Exam *</label>
              <select
                value={exam}
                onChange={(e) => setExam(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-rose-500"
              >
                {EXAM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                Year / Shift Label
              </label>
              <input
                type="text"
                value={yearLabel}
                onChange={(e) => setYearLabel(e.target.value)}
                placeholder="e.g. 27 July 2022 Shift 1"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Mathematics"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">Chapter</label>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Matrices & Determinants"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Searchable Linked Test Picker */}
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3.5 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-[11px] font-black uppercase tracking-wider text-indigo-900">
                Linked Chapter Test (Stores Test ID Safely)
              </label>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={testSearch}
                  onChange={(e) => setTestSearch(e.target.value)}
                  placeholder="Filter tests..."
                  className="w-full pl-8 pr-2.5 py-1 rounded-lg border border-indigo-200 bg-white text-[11px] text-slate-800"
                />
              </div>
            </div>
            <select
              value={linkedTestId}
              onChange={(e) => setLinkedTestId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="">-- No Specific Test (Opens Exam Test Series) --</option>
              {selectedTestObj && !filteredTests.some((ft) => ft.id === selectedTestObj.id) && (
                <option value={selectedTestObj.id}>
                  [{selectedTestObj.examCategory}] {selectedTestObj.title} ({selectedTestObj.totalQuestions} Qs ·{' '}
                  {selectedTestObj.isFree ? 'Free' : 'Pro'}
                  {selectedTestObj.hasRevisionNotes ? ' · Notes PDF' : ''})
                </option>
              )}
              {filteredTests.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.examCategory}] {t.title} ({t.totalQuestions} Qs · {t.isFree ? 'Free' : 'Pro'}
                  {t.hasRevisionNotes ? ' · Notes PDF' : ''})
                </option>
              ))}
            </select>
            {selectedTestObj && (
              <p className="text-[11px] font-semibold text-indigo-800">
                {selectedTestObj.hasRevisionNotes
                  ? `Revision Notes PDF auto-detected (${selectedTestObj.revisionNotesFileName || 'attached'}). Leave override blank below to use it automatically.`
                  : 'This linked test has no uploaded Notes PDF yet (Notes button will stay hidden unless you add an override URL below).'}
              </p>
            )}
          </div>

          {/* Notes Override + Pin + Active */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                Revision Notes URL Override (Optional)
              </label>
              <input
                type="text"
                value={notesUrl}
                onChange={(e) => setNotesUrl(e.target.value)}
                placeholder="Leave blank to auto-use linked test PDF"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="sm:col-span-6 flex flex-wrap items-center gap-4 pb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="w-4 h-4 rounded text-amber-600"
                />
                <span>Pin to Top (max 3)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600"
                />
                <span>Active (Visible to Students)</span>
              </label>
            </div>
          </div>

          {formError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              <span>{formSuccess}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? 'Save Reel Changes' : 'Add PYQ Reel to Live Feed'}</span>
          </button>
        </form>

        {/* Live Student Card Preview (§7) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-rose-500" />
              <span>Live Student Preview</span>
            </span>
            {!isActive && (
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">Hidden</span>
            )}
          </div>

          <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[9/16] max-h-[430px] mx-auto flex flex-col justify-between shadow-lg">
            {previewVideoId ? (
              <img
                src={`https://i.ytimg.com/vi/${previewVideoId}/hqdefault.jpg`}
                alt={title || 'Preview thumbnail'}
                className="absolute inset-0 w-full h-full object-cover opacity-90"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-indigo-950 via-slate-900 to-rose-950 flex items-center justify-center p-4 text-center">
                <p className="text-xs font-bold text-slate-300">Paste YouTube Short URL for thumbnail preview</p>
              </div>
            )}

            <div className="h-14 bg-gradient-to-b from-slate-950/60 to-transparent relative z-10" />

            <div className="relative z-10 bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent pt-8 pb-3.5 px-3 space-y-2">
              <div className="flex flex-wrap gap-1">
                {isPinned && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                    Pinned
                  </span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-indigo-500 text-white text-[9px] font-black uppercase">
                  {formatReelExamLabel(exam)}
                  {yearLabel ? ` · ${yearLabel}` : ''}
                </span>
                {(subject || chapter) && (
                  <span className="px-1.5 py-0.5 rounded bg-white/15 text-white text-[9px] font-bold truncate max-w-[140px]">
                    {[subject, chapter].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>

              <p className="text-xs font-extrabold text-white line-clamp-2">
                {title || 'Chapter / PYQ Short Title appears here'}
              </p>

              <div className="w-full py-2 px-3 rounded-lg bg-indigo-600 text-white text-[11px] font-black text-center flex items-center justify-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                <span className="truncate">
                  {selectedTestObj ? `Chapter Test Do · ${selectedTestObj.totalQuestions} Qs` : 'Chapter Test Do'}
                </span>
              </div>

              <div className="flex gap-1.5">
                {(Boolean(notesUrl.trim()) || selectedTestObj?.hasRevisionNotes) && (
                  <div className="flex-1 py-1.5 rounded-lg bg-white/15 border border-white/20 text-white text-[10px] font-bold flex items-center justify-center gap-1">
                    <FileText className="w-3 h-3 text-emerald-300" />
                    <span>Notes</span>
                  </div>
                )}
                <div className="flex-1 py-1.5 rounded-lg bg-white/15 border border-white/20 text-white text-[10px] font-bold flex items-center justify-center gap-1">
                  <Share2 className="w-3 h-3" />
                  <span>Share</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Drag-to-Reorder & Manage Reels Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              PYQ Reels Queue ({reels.length})
            </h3>
            <p className="text-xs text-slate-500">
              Drag rows (or use &uarr;/&darr;) to reorder. Pinned items always appear first in student feeds.
            </p>
          </div>
          {reordering && (
            <span className="text-xs font-bold text-indigo-600 inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving order...
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-14 text-center text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-rose-600" />
            <span className="text-sm font-medium">Loading PYQ Reels queue...</span>
          </div>
        ) : reels.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500">
            No PYQ Reels added yet. Paste a YouTube Shorts URL above to publish the first Reel!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reels.map((r, idx) => (
              <div
                key={r.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleDropReorder(idx)}
                className={`p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                  dragIndex === idx ? 'bg-indigo-50/70' : !r.isActive ? 'bg-slate-50/70 opacity-75' : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="flex flex-col items-center gap-0.5 pt-1 text-slate-400 cursor-grab shrink-0">
                    <GripVertical className="w-4 h-4" />
                    <button
                      type="button"
                      disabled={idx === 0 || reordering}
                      onClick={() => void handleMoveOrder(idx, -1)}
                      className="p-0.5 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === reels.length - 1 || reordering}
                      onClick={() => void handleMoveOrder(idx, 1)}
                      className="p-0.5 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>

                  <img
                    src={`https://i.ytimg.com/vi/${r.youtubeVideoId}/mqdefault.jpg`}
                    alt={r.title}
                    className="w-16 h-24 rounded-xl object-cover bg-slate-900 shrink-0 border border-slate-200"
                  />

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.isPinned && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                          Pinned
                        </span>
                      )}
                      {!r.isActive && (
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-black uppercase">
                          Hidden
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-extrabold">
                        {formatReelExamLabel(r.exam)}
                        {r.yearLabel ? ` · ${r.yearLabel}` : ''}
                      </span>
                      {(r.subject || r.chapter) && (
                        <span className="text-[11px] font-semibold text-slate-600">
                          {[r.subject, r.chapter].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-black text-slate-900 leading-snug">{r.title}</p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono text-indigo-600">/reels?video={r.slug}</span>
                      {r.linkedTest && (
                        <span className="text-emerald-700 font-semibold">
                          Linked: {r.linkedTest.title}
                        </span>
                      )}
                      {r.hasNotes && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]">
                          Notes Ready
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600 pt-0.5">
                      <span>Views: {r.stats?.views ?? 0}</span>
                      <span>Test Clicks: {r.stats?.testClicks ?? 0}</span>
                      <span>Notes Clicks: {r.stats?.notesClicks ?? 0}</span>
                      <span>Shares: {r.stats?.shares ?? 0}</span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Link
                    to={`/reels?view=student&video=${encodeURIComponent(r.slug)}`}
                    target="_blank"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(r)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                      r.isPinned
                        ? 'bg-amber-100 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                    title={r.isPinned ? 'Unpin' : 'Pin to top'}
                  >
                    {r.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    <span>{r.isPinned ? 'Unpin' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(r)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                      r.isActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-slate-100 border-slate-300 text-slate-600'
                    }`}
                  >
                    {r.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{r.isActive ? 'Live' : 'Hidden'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadForEdit(r)}
                    className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(r)}
                    className="px-2 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold inline-flex items-center cursor-pointer"
                    title="Delete reel"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
