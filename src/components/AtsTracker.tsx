// Visual tracker of which numbers (2..6, 8..12) have been rolled since the current shooter started.
// Used to show progress toward Small / Tall / All bonus payouts.

import { ATS_SMALL, ATS_TALL, type RollTotal } from '../engine/types';
import { motion } from 'framer-motion';

interface AtsTrackerProps {
  hits: ReadonlyArray<RollTotal>;
}

export function AtsTracker({ hits }: AtsTrackerProps) {
  return (
    <div className="flex flex-col gap-1 items-center font-display w-full">
      <div className="flex justify-between w-full px-2">
        <Group label="SMALL" numbers={ATS_SMALL} hits={hits} accent="#c0392b" />
        <Group label="TALL" numbers={ATS_TALL} hits={hits} accent="#1f8a4c" />
      </div>
    </div>
  );
}

interface GroupProps {
  label: string;
  numbers: ReadonlyArray<RollTotal>;
  hits: ReadonlyArray<RollTotal>;
  accent: string;
}

function Group({ label, numbers, hits, accent }: GroupProps) {
  const allHit = numbers.every((n) => hits.includes(n));
  return (
    <div className="flex flex-col items-center">
      <div
        className="text-[9px] tracking-[0.2em] mb-0.5"
        style={{ color: allHit ? '#f6d36b' : 'rgba(246,211,107,0.6)' }}
      >
        {label}
      </div>
      <div className="flex gap-1">
        {numbers.map((n) => {
          const hit = hits.includes(n);
          return (
            <motion.div
              key={n}
              animate={{ scale: hit ? 1 : 0.92 }}
              transition={{ type: 'spring', stiffness: 300 }}
              className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border"
              style={{
                background: hit ? accent : 'rgba(0,0,0,0.4)',
                borderColor: hit ? '#f6d36b' : 'rgba(246,211,107,0.3)',
                color: hit ? '#fff' : 'rgba(246,211,107,0.55)',
                boxShadow: hit ? '0 0 8px rgba(246,211,107,0.45)' : 'none',
              }}
            >
              {n}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
