import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  FileCheck2,
  GraduationCap,
  Layers,
  PlayCircle,
  School,
  Sparkles,
  Award,
  Loader2,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { fetchCoursesApi, type CourseSummary } from '../utils/coursesApi';

export default function AcademicsHubPage() {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCoursesApi('SCHOOL_COLLEGE')
      .then((list) => {
        if (active) setCourses(list);
      })
      .catch(() => {
        if (active) setCourses([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/40 via-white to-slate-100 flex flex-col">
      <Navbar />

      {/* Header Banner */}
      <section className="bg-gradient-to-br from-amber-950 via-orange-950 to-slate-900 text-white py-10 sm:py-14 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-bold mb-4">
            <School className="w-3.5 h-3.5" />
            <span>Section 03 — School &amp; College Academics</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight max-w-2xl">
            Class 8th–12th Boards &amp; B.Tech Academic Portal
          </h1>
          <p className="mt-3 text-sm sm:text-base text-amber-100/90 max-w-2xl leading-relaxed">
            Attempt chapter tests &amp; full board papers, upload handwritten answer sheets via mobile camera or PDF for faculty grading, and follow structured academic video courses.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/academics/test-series"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-amber-950 font-extrabold text-xs sm:text-sm hover:bg-amber-50 transition-colors"
            >
              <Layers className="w-4 h-4" />
              <span>Open Mock Tests</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/academics/report-cards"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-white font-bold text-xs sm:text-sm hover:bg-amber-500/30 transition-colors"
            >
              <Award className="w-4 h-4" />
              <span>My Report Cards &amp; Answer Sheets</span>
            </Link>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Subsections */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900">Class 8th – 12th Boards</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              CBSE, ISC &amp; ICSE previous-year papers, Physics, Chemistry, Maths &amp; Computer Science practice tests with subjective support.
            </p>
            <Link
              to="/academics/test-series"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 hover:text-amber-800 pt-1"
            >
              <span>Go to Board Tests</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900">B.Tech Semester Prep</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Core Engineering Mathematics, Programming in C/Python, Data Structures &amp; subject-wise revision modules.
            </p>
            <Link
              to="/academics/test-series"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-800 pt-1"
            >
              <span>Explore B.Tech Tests</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900">Written Answer Grading</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Submit descriptive answers via live phone camera or PDF within the secure 10-minute window and view faculty remarks.
            </p>
            <Link
              to="/academics/report-cards"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 pt-1"
            >
              <span>View Report Cards</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Academic Courses Section (Synced with Admin Course Builder) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-600" />
                <span>School &amp; College Video Courses</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Structured syllabus tracks with video lectures and interactive practice code.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
              <span>Loading academic courses...</span>
            </div>
          ) : courses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-amber-300 p-8 text-center space-y-2">
              <PlayCircle className="w-8 h-8 text-amber-500 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">Academic Video Modules Coming Soon</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Faculty can add Class 8th–12th &amp; B.Tech video courses anytime from the Course Manager in Skill Courses.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((course) => (
                <Link
                  key={course.id}
                  to={`/academics/course/${course.slug}`}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-amber-300 hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase">
                        {course.category}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">{course.level}</span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 group-hover:text-amber-700 transition-colors">
                      {course.title}
                    </h3>
                    {course.subtitle && (
                      <p className="text-xs text-slate-600 line-clamp-2">{course.subtitle}</p>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-amber-700">
                    <span>
                      {course.moduleCount} Modules &bull; {course.lessonCount} Lessons
                    </span>
                    <span className="inline-flex items-center gap-1">
                      Open <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
