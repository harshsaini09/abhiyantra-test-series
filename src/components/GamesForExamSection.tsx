import { ArrowRight, Gamepad2, Headphones, Timer, Trophy } from 'lucide-react';

export function GamesForExamSection() {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
            <Gamepad2 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              Games for Exam
            </h2>
            <p className="text-[11px] text-slate-500 font-medium">
              Interactive revision games &amp; rapid-fire challenges — no sign-up needed to play.
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-extrabold uppercase tracking-wider">
          Free Practice Games
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        <a
          href="/challenge"
          className="group relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-white p-3.5 sm:p-4 shadow-xs hover:shadow-lg hover:border-indigo-400 transition-all flex flex-col justify-between gap-2.5"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-extrabold">
                <Timer className="w-3.5 h-3.5" />
                60 Seconds Rapid-Fire
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                <Trophy className="w-3 h-3" />
                Daily Leaderboard
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-indigo-700 transition-colors">
              Abhiyantra 60 Second Challenge
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              JEE Main, Class 12 Boards, GATE &amp; IIT JAM ke rapid-fire MCQs, streak multipliers, 3 lifelines aur 1-tap Instagram Story Score Card.
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-500">All Exams · Live Question Bank</span>
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-indigo-600 group-hover:translate-x-0.5 transition-transform">
              <span>Play Now</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
        </a>

        <a
          href="/games/gate-maths"
          className="group relative overflow-hidden rounded-2xl border border-violet-200/80 bg-white p-3.5 sm:p-4 shadow-xs hover:shadow-lg hover:border-violet-400 transition-all flex flex-col justify-between gap-2.5"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-extrabold">
                <Headphones className="w-3.5 h-3.5" />
                6 Missions + Voice Notes
              </span>
              <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                47 GATE PYQs
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-violet-700 transition-colors">
              GATE Maths Revision App
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Linear Algebra, Calculus, Differential Equations, Complex Variables, Probability &amp; Numerical Methods — KaTeX formulas, flashcards, Formula Vault &amp; 13-mark Final Boss.
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-500">GATE Engineering Mathematics</span>
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-violet-600 group-hover:translate-x-0.5 transition-transform">
              <span>Start Revision</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
        </a>
      </div>
    </section>
  );
}
