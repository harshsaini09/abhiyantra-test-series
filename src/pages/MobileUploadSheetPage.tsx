import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Loader2, AlertTriangle, ShieldCheck } from 'lucide-react';
import AnswerSheetUploader from '../components/AnswerSheetUploader';
import { fetchAnswerSheetStatusApi } from '../utils/api';
import type { AnswerSheetSubmissionSummary } from '../types';

export default function MobileUploadSheetPage() {
  const [searchParams] = useSearchParams();
  const submissionId = searchParams.get('submissionId') || '';
  const token = searchParams.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submission, setSubmission] = useState<AnswerSheetSubmissionSummary | null>(null);
  const [serverNow, setServerNow] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!submissionId || !token) {
      setError('Invalid QR upload link. Missing submissionId or security token.');
      setLoading(false);
      return;
    }

    let mounted = true;
    fetchAnswerSheetStatusApi(submissionId, token)
      .then((res) => {
        if (!mounted) return;
        setSubmission(res.submission);
        setServerNow(res.serverNow);
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || 'Unable to verify mobile QR upload link.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [submissionId, token]);

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:px-6 flex flex-col items-center">
      <div className="w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2 text-indigo-950 font-extrabold text-sm">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <span>Abhiyantra Mobile Sheet Upload</span>
          </div>
          <Link to="/academics/report-cards" className="text-xs font-bold text-indigo-600 hover:underline">
            Dashboard
          </Link>
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl p-10 border border-slate-200 text-center space-y-3 shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
            <p className="text-xs font-bold text-slate-600">Verifying secure timed upload link...</p>
          </div>
        ) : error || !submission ? (
          <div className="bg-rose-50 border-2 border-rose-200 rounded-3xl p-6 text-rose-900 space-y-2 shadow-sm">
            <div className="flex items-center gap-2 font-extrabold text-base">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>Link Unavailable</span>
            </div>
            <p className="text-xs text-rose-800">{error || 'Upload session could not be found.'}</p>
          </div>
        ) : (
          <AnswerSheetUploader
            submissionId={submission.id}
            testTitle={submission.testTitle || 'Exam Test Paper'}
            initialDeadlineAt={submission.uploadDeadlineAt}
            initialServerNow={serverNow}
            initialStatus={submission.status}
            handoffToken={token}
            allowQrHandoff={false}
          />
        )}
      </div>
    </div>
  );
}
