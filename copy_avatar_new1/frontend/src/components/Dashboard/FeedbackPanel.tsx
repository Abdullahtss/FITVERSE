'use client';

import { useRef, useEffect } from 'react';
import type { CoachFeedback } from '@shared/types';

interface Props { feedbackLog: CoachFeedback[]; }

const severityMark = (s: string) =>
  s === 'correct' ? '+' : s === 'warning' ? '!' : 'x';

const severityColor = (s: string) =>
  s === 'correct' ? 'text-accent-green' : s === 'warning' ? 'text-accent-yellow' : 'text-accent-red';

export function FeedbackPanel({ feedbackLog }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [feedbackLog.length]);

  const recent = feedbackLog.slice(-20);

  return (
    <div className="panel flex-1 p-3 overflow-y-auto" style={{ maxHeight: 280 }}>
      <div className="text-[11px] uppercase tracking-wider text-[#6b645c] mb-2">Notes</div>
      {recent.length === 0 ? (
        <div className="text-[#5c564e] text-sm mt-4">
          Coaching notes show up here once you start.
        </div>
      ) : (
        recent.map((fb, i) => {
          const isNewest = i === recent.length - 1;
          return (
            <div
              key={fb.id}
              className={`flex items-start gap-2 mb-1 ${
                isNewest ? 'py-1.5' : 'py-0.5 opacity-45'
              }`}
            >
              <span className={`font-display shrink-0 ${severityColor(fb.severity)} ${isNewest ? 'text-sm' : 'text-xs'}`}>
                {severityMark(fb.severity)}
              </span>
              <span className={`${severityColor(fb.severity)} ${isNewest ? 'text-sm' : 'text-xs'}`}>
                {fb.message}
              </span>
            </div>
          );
        })
      )}
      <div ref={bottomRef} />
    </div>
  );
}
