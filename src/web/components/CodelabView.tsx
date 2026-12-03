import { useState } from 'react';
import { AlertCircle, BookOpen, CheckCircle2, Terminal } from 'lucide-react';
import { CODELAB_MODULES, verifyCodelabAnswer } from '@shared/codelab';

interface CodelabViewProps {
  onBackToWorkbench: () => void;
}

export function CodelabView({ onBackToWorkbench }: CodelabViewProps) {
  const [activeId, setActiveId] = useState<string>(CODELAB_MODULES[0].id);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const activeModule =
    CODELAB_MODULES.find((m) => m.id === activeId) ?? CODELAB_MODULES[0];

  const completedCount = CODELAB_MODULES.filter(
    (m) => answers[m.id] !== undefined && verifyCodelabAnswer(m.id, answers[m.id]),
  ).length;

  const selectedOption = answers[activeModule.id];
  const hasAnswered = selectedOption !== undefined;
  const isCorrect =
    hasAnswered && verifyCodelabAnswer(activeModule.id, selectedOption);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-[rgba(230,237,247,0.08)]">
        <div>
          <h1 className="text-xl font-semibold text-[#E6EDF7] tracking-tight">
            QNX Neutrino 8.0 Sensor Fusion &amp; .kev Trace Codelab
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Five hands-on modules covering qcc cross-compilation, lockless /dev/shmem rings, SIGEV_PULSE 100 Hz loops, priority ceilings, and .kev debugging.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-[#94A3B8] bg-[#121826] border border-[rgba(230,237,247,0.08)] px-3 py-1.5 rounded-lg">
            Completed {completedCount} / {CODELAB_MODULES.length}
          </span>
          <button
            type="button"
            onClick={onBackToWorkbench}
            className="text-sm font-medium bg-[#212B3D] hover:bg-[#2A364B] text-[#E6EDF7] border border-[rgba(230,237,247,0.1)] px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Back to Workbench
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 space-y-2.5">
          {CODELAB_MODULES.map((mod) => {
            const modAnswered = answers[mod.id] !== undefined;
            const modPassed =
              modAnswered && verifyCodelabAnswer(mod.id, answers[mod.id]);
            const isActive = mod.id === activeModule.id;

            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveId(mod.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#192131] border-[#38BDF8]/50'
                    : 'bg-[#121826] border-[rgba(230,237,247,0.08)] hover:bg-[#192131]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#38BDF8] tabular-nums">
                    Module {mod.stepNumber} · {mod.durationMinutes} min
                  </span>
                  {modPassed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
                  ) : (
                    <BookOpen className="w-4 h-4 text-[#64748B]" strokeWidth={1.5} />
                  )}
                </div>
                <div className="text-sm font-medium text-[#E6EDF7] mt-1.5">
                  {mod.title}
                </div>
                <div className="text-xs font-mono text-[#64748B] mt-1 truncate">
                  {mod.qnxApiFocus}
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#94A3B8]">
              <span className="text-[#38BDF8]">Module {activeModule.stepNumber}</span>
              <span>·</span>
              <span>{activeModule.qnxApiFocus}</span>
              <span>·</span>
              <span>{activeModule.durationMinutes} min</span>
            </div>
            <h2 className="text-lg font-semibold text-[#E6EDF7] mt-2">
              {activeModule.title}
            </h2>
            <p className="text-sm text-[#94A3B8] mt-2 leading-relaxed">
              {activeModule.summary}
            </p>
          </div>

          <div className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-4 space-y-2.5">
            <h3 className="text-sm font-medium text-[#E6EDF7]">
              Architecture checkpoints
            </h3>
            <ul className="space-y-2">
              {activeModule.concepts.map((concept, idx) => (
                <li key={idx} className="text-sm text-[#94A3B8] flex items-start gap-2.5">
                  <span className="font-mono text-xs text-[#38BDF8] mt-0.5 tabular-nums">
                    0{idx + 1}
                  </span>
                  <span>{concept}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#94A3B8] mb-2">
              <Terminal className="w-4 h-4 text-[#38BDF8]" strokeWidth={1.5} />
              <span>QNX SDP 8.0 target command</span>
            </div>
            <pre className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-3.5 text-xs font-mono text-[#E6EDF7] overflow-x-auto">
              <code>{activeModule.cliCommand}</code>
            </pre>
          </div>

          <div>
            <div className="text-xs font-mono text-[#94A3B8] mb-2">
              Reference C11 / Makefile snippet (qnx-target/)
            </div>
            <pre className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-3.5 text-xs font-mono text-[#E6EDF7] overflow-x-auto leading-relaxed">
              <code>{activeModule.codeSnippet}</code>
            </pre>
          </div>

          <div className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-medium text-[#E6EDF7]">
              Verification check
            </h3>
            <p className="text-sm text-[#94A3B8]">{activeModule.question}</p>
            <div className="space-y-2">
              {activeModule.options.map((opt, idx) => {
                const chosen = selectedOption === idx;
                const right = idx === activeModule.correctIndex;
                let borderStyle = 'border-[rgba(230,237,247,0.08)] hover:bg-[#121826]';
                if (hasAnswered && chosen && right) {
                  borderStyle = 'border-[#10B981]/60 bg-[#10B981]/10';
                } else if (hasAnswered && chosen && !right) {
                  borderStyle = 'border-[#EF4444]/60 bg-[#EF4444]/10';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [activeModule.id]: idx }))
                    }
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-sm text-[#E6EDF7] transition-colors cursor-pointer ${borderStyle}`}
                  >
                    <span className="font-mono text-xs text-[#64748B] mr-2.5">
                      [{String.fromCharCode(65 + idx)}]
                    </span>
                    {opt}
                  </button>
                );
              })}
            </div>

            {hasAnswered && (
              <div
                className={`flex items-start gap-2.5 p-3 rounded-lg text-xs leading-relaxed ${
                  isCorrect
                    ? 'bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25'
                    : 'bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/25'
                }`}
              >
                {isCorrect ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                )}
                <span>{activeModule.explanation}</span>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
