'use client';

import { useState, useMemo } from 'react';
import { useAppStore } from '@/store/appStore';
import type { Exercise } from '@shared/types';
import axios from 'axios';
import toast from 'react-hot-toast';

const API = process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : 'https://206f7aad-5914-4f94-952f-7ca67651ffda-00-cg7idyc9hp6e.sisko.replit.dev';

const CATEGORIES = ['strength','cardio','yoga','martial_arts','boxing','stretching','dance','custom'];
const DIFFICULTIES = ['beginner','intermediate','advanced'];

const isTrained = (ex: Exercise) => Boolean(ex.template_id);

function titleCase(s: string) {
  return s.replace(/\b\w/g, c => c.toUpperCase());
}

function AddExerciseModal({ onClose, onCreated }: { onClose: () => void; onCreated: (ex: Exercise) => void }) {
  const [name,        setName]        = useState('');
  const [category,    setCategory]    = useState('strength');
  const [difficulty,  setDifficulty]  = useState('beginner');
  const [description, setDescription] = useState('');
  const [saving,      setSaving]      = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { data } = await axios.post(`${API}/api/exercises`, {
        name: name.trim(), category, difficulty, description,
      });
      toast.success(`"${data.data.name}" added`);
      onCreated(data.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to create exercise');
    } finally {
      setSaving(false);
    }
  };

  const field = 'w-full bg-dark-900 border border-dark-500 px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-400';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="panel w-full max-w-md p-6">
        <div className="flex items-baseline justify-between mb-5">
          <h3 className="text-xl text-white">New exercise</h3>
          <button onClick={onClose} className="text-sm text-[#9a9086] hover:text-white">Close</button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-[#9a9086] mb-1 block">Name</label>
            <input
              value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Bicep Curl"
              className={field}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[#9a9086] mb-1 block">Category</label>
              <select value={category} onChange={e => setCategory(e.target.value)} className={field}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c.replace('_',' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[#9a9086] mb-1 block">Difficulty</label>
              <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className={field}>
                {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-[#9a9086] mb-1 block">Notes (optional)</label>
            <textarea
              value={description} onChange={e => setDescription(e.target.value)}
              rows={2}
              className={`${field} resize-none`}
            />
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn btn-ghost flex-1">Cancel</button>
            <button type="submit" disabled={saving || !name.trim()} className="btn btn-primary flex-1">
              {saving ? 'Saving…' : 'Add'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VariationRow({ ex, selected, onSelect }: { ex: Exercise; selected: boolean; onSelect: () => void }) {
  const trained = isTrained(ex);
  return (
    <button
      onClick={onSelect}
      className={`w-full py-2.5 px-3 text-left flex items-center justify-between gap-3 border-b border-dark-600 last:border-b-0 ${
        selected ? 'bg-brand-900/40 text-white' : 'text-[#d8cfc4] hover:bg-dark-700 hover:text-white'
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm truncate">{ex.name}</div>
        <div className="text-[11px] text-[#7d746b] mt-0.5 capitalize truncate">
          {[ex.equipment, ex.difficulty, ex.mechanic].filter(Boolean).join('  ·  ')}
        </div>
      </div>
      <span className={`text-[10px] uppercase tracking-wider shrink-0 ${trained ? 'text-accent-green' : 'text-[#6b645c]'}`}>
        {trained ? 'Ready' : 'Not trained'}
      </span>
    </button>
  );
}

export function HomePage() {
  const { exercises, selectedExercise, setSelectedExercise, setMode, setExercises } = useAppStore();
  const [showModal, setShowModal] = useState(false);

  const [muscle, setMuscle] = useState<string | null>(null);
  const [movement, setMovement] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [trainedOnly, setTrainedOnly] = useState(false);
  const [equipment, setEquipment] = useState('all');

  const handleExerciseCreated = (ex: Exercise) => {
    setExercises([...exercises, ex]);
    setSelectedExercise(ex);
    setShowModal(false);
  };

  const pool = useMemo(
    () => (trainedOnly ? exercises.filter(isTrained) : exercises),
    [exercises, trainedOnly]
  );

  const muscleGroups = useMemo(() => {
    const map = new Map<string, { variations: number; trained: number }>();
    for (const ex of pool) {
      const key = ex.muscle_group || 'other';
      const entry = map.get(key) || { variations: 0, trained: 0 };
      entry.variations += 1;
      if (isTrained(ex)) entry.trained += 1;
      map.set(key, entry);
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.variations - a.variations);
  }, [pool]);

  const movements = useMemo(() => {
    if (!muscle) return [];
    const map = new Map<string, { variations: number; trained: number }>();
    for (const ex of pool) {
      if ((ex.muscle_group || 'other') !== muscle) continue;
      const key = ex.movement || 'Other';
      const entry = map.get(key) || { variations: 0, trained: 0 };
      entry.variations += 1;
      if (isTrained(ex)) entry.trained += 1;
      map.set(key, entry);
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.variations - a.variations);
  }, [pool, muscle]);

  const equipmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ex of pool) if (ex.equipment) set.add(ex.equipment);
    return ['all', ...Array.from(set).sort()];
  }, [pool]);

  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return null;
    return pool
      .filter(ex => ex.name.toLowerCase().includes(term))
      .slice(0, 60);
  }, [pool, search]);

  const variations = useMemo(() => {
    if (!muscle || !movement) return [];
    return pool
      .filter(ex =>
        (ex.muscle_group || 'other') === muscle &&
        (ex.movement || 'Other') === movement &&
        (equipment === 'all' || ex.equipment === equipment)
      )
      .sort((a, b) => Number(isTrained(b)) - Number(isTrained(a)) || a.name.localeCompare(b.name));
  }, [pool, muscle, movement, equipment]);

  const totalTrained = useMemo(() => exercises.filter(isTrained).length, [exercises]);
  const selectedTrained = selectedExercise ? isTrained(selectedExercise) : false;

  const field = 'bg-dark-900 border border-dark-500 px-3 py-1.5 text-sm text-white focus:outline-none focus:border-brand-400';

  return (
    <div className="min-h-screen flex flex-col">
      {showModal && (
        <AddExerciseModal
          onClose={() => setShowModal(false)}
          onCreated={handleExerciseCreated}
        />
      )}

      <header className="border-b border-dark-600 px-6 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-brand-400 mb-1">Fitverse</p>
            <h1 className="text-4xl sm:text-5xl text-white leading-none">Floor coach</h1>
          </div>
          <p className="text-sm text-[#9a9086] pb-1">
            {totalTrained} ready to coach
            <span className="text-dark-500 mx-2">/</span>
            {exercises.length} in the book
          </p>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-8 grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-10">
        <section>
          <div className="flex flex-wrap items-center gap-2 mb-5">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Find a variation"
              className={`${field} w-52`}
            />
            <button
              onClick={() => setTrainedOnly(v => !v)}
              className={`text-[11px] uppercase tracking-wider px-3 py-1.5 border ${
                trainedOnly
                  ? 'border-accent-green text-accent-green'
                  : 'border-dark-500 text-[#9a9086] hover:text-white'
              }`}
            >
              {trainedOnly ? 'Showing ready' : 'Ready only'}
            </button>
            <button onClick={() => setShowModal(true)} className="ml-auto text-[11px] uppercase tracking-wider text-[#9a9086] hover:text-white">
              + Add exercise
            </button>
          </div>

          {!searchResults && (muscle || movement) && (
            <div className="flex items-center gap-2 mb-4 text-xs text-[#9a9086]">
              <button
                onClick={() => { setMuscle(null); setMovement(null); }}
                className="hover:text-white"
              >
                All groups
              </button>
              {muscle && (
                <>
                  <span className="text-dark-500">/</span>
                  <button
                    onClick={() => setMovement(null)}
                    className={movement ? 'hover:text-white capitalize' : 'text-white capitalize'}
                  >
                    {titleCase(muscle)}
                  </button>
                </>
              )}
              {movement && (
                <>
                  <span className="text-dark-500">/</span>
                  <span className="text-white">{movement}</span>
                </>
              )}
            </div>
          )}

          {searchResults ? (
            <div className="panel max-h-[28rem] overflow-y-auto">
              {searchResults.length === 0 && (
                <p className="text-[#9a9086] text-sm px-4 py-8">Nothing matches “{search}”.</p>
              )}
              {searchResults.map(ex => (
                <VariationRow
                  key={ex.id}
                  ex={ex}
                  selected={selectedExercise?.id === ex.id}
                  onSelect={() => setSelectedExercise(ex)}
                />
              ))}
            </div>
          ) : !muscle ? (
            <div className="panel divide-y divide-dark-600">
              {muscleGroups.map((g, i) => (
                <button
                  key={g.name}
                  onClick={() => { setMuscle(g.name); setMovement(null); }}
                  className="w-full px-4 py-3 flex items-baseline gap-4 text-left hover:bg-dark-700"
                >
                  <span className="text-[11px] text-[#6b645c] w-6 tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1 font-display text-lg text-white">{titleCase(g.name)}</span>
                  <span className="text-[12px] text-[#9a9086] tabular-nums">{g.variations}</span>
                  {g.trained > 0 && (
                    <span className="text-[11px] text-accent-green tabular-nums w-16 text-right">{g.trained} ready</span>
                  )}
                </button>
              ))}
            </div>
          ) : !movement ? (
            <div className="panel divide-y divide-dark-600">
              {movements.map((m, i) => (
                <button
                  key={m.name}
                  onClick={() => setMovement(m.name)}
                  className="w-full px-4 py-3 flex items-baseline gap-4 text-left hover:bg-dark-700"
                >
                  <span className="text-[11px] text-[#6b645c] w-6 tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1 font-display text-lg text-white">{m.name}</span>
                  <span className="text-[12px] text-[#9a9086] tabular-nums">{m.variations}</span>
                  {m.trained > 0 && (
                    <span className="text-[11px] text-accent-green tabular-nums w-16 text-right">{m.trained} ready</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 mb-3">
                <span className="text-[11px] uppercase tracking-wider text-[#9a9086]">Gear</span>
                <select
                  value={equipment}
                  onChange={e => setEquipment(e.target.value)}
                  className={field}
                >
                  {equipmentOptions.map(opt => (
                    <option key={opt} value={opt}>{opt === 'all' ? 'Any' : opt}</option>
                  ))}
                </select>
                <span className="text-[12px] text-[#6b645c]">{variations.length} shown</span>
              </div>
              <div className="panel max-h-[28rem] overflow-y-auto">
                {variations.length === 0 && (
                  <p className="text-[#9a9086] text-sm px-4 py-8">Nothing for that equipment filter.</p>
                )}
                {variations.map(ex => (
                  <VariationRow
                    key={ex.id}
                    ex={ex}
                    selected={selectedExercise?.id === ex.id}
                    onSelect={() => setSelectedExercise(ex)}
                  />
                ))}
              </div>
            </>
          )}
        </section>

        <aside className="lg:sticky lg:top-8 h-fit">
          {selectedExercise ? (
            <div className="border-t-2 border-brand-500 pt-4">
              <p className="text-[11px] uppercase tracking-wider text-[#9a9086] mb-1">On the floor</p>
              <p className="text-2xl font-display text-white leading-tight mb-2" style={{ textTransform: 'none', letterSpacing: 0 }}>
                {selectedExercise.name}
              </p>
              <p className="text-xs text-[#9a9086] capitalize mb-4">
                {[selectedExercise.muscle_group, selectedExercise.movement, selectedExercise.equipment]
                  .filter(Boolean).join('  ·  ')}
              </p>
              <p className={`text-[11px] uppercase tracking-wider mb-6 ${selectedTrained ? 'text-accent-green' : 'text-[#6b645c]'}`}>
                {selectedTrained ? 'Coach is ready' : 'Needs a template first'}
              </p>
              <div className="flex flex-col gap-2">
                <button onClick={() => setMode('training')} className="btn btn-ghost w-full">
                  Record a demo
                </button>
                <button
                  onClick={() => setMode('coaching')}
                  disabled={!selectedTrained}
                  className="btn btn-primary w-full"
                >
                  Start coaching
                </button>
              </div>
              {!selectedTrained && (
                <p className="text-[11px] text-[#6b645c] mt-3">
                  Record a demo, or pick a variation marked ready.
                </p>
              )}
            </div>
          ) : (
            <div className="border-t border-dark-600 pt-4">
              <p className="text-sm text-[#9a9086] leading-relaxed">
                Open a muscle group, pick the movement, then the exact variation. Coaching stays locked until that variation has a template.
              </p>
            </div>
          )}
        </aside>
      </main>

      <footer className="px-6 py-4 text-[11px] text-[#5c564e] border-t border-dark-600">
        <div className="max-w-6xl mx-auto">Pose stays in the browser. Nothing is uploaded.</div>
      </footer>
    </div>
  );
}
