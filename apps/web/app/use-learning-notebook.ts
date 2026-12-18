'use client';
import { useEffect, useRef, useState } from 'react';
import {
  emptyNotebook,
  editNotebook,
  readNotebook,
  saveNotebook,
  notebookKey,
  type LearningReflection,
} from '../src/learning-desk';

export function useLearningNotebook() {
  const [value, setValue] = useState(emptyNotebook);
  const [ready, setReady] = useState(false);
  const [remember, setRemember] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState(
    'Your notebook stays in this tab until you choose browser storage.',
  );
  const raw = useRef<string | null>(null);
  function load() {
    try {
      const stored = readNotebook(window.localStorage);
      raw.current = stored.raw;
      if (stored.status !== 'ready') {
        setConflict(true);
        setNotice(
          'Stored notebook could not be read. Current writing is retained. Download it before resetting the notebook.',
        );
        return;
      }
      setValue(stored.value ?? emptyNotebook());
      setRemember(stored.value !== null);
      setConflict(false);
      setDirty(false);
      setNotice(
        stored.value
          ? 'Notebook resumed from this browser.'
          : 'Your notebook stays in this tab until you choose browser storage.',
      );
    } catch {
      setNotice(
        'Browser storage is blocked. You can write here and download your record.',
      );
    }
  }
  useEffect(() => {
    load();
    setReady(true);
  }, []);
  function save() {
    try {
      const result = saveNotebook(window.localStorage, value, raw.current);
      if (result !== 'saved') {
        setConflict(result === 'conflict');
        setNotice(
          result === 'conflict'
            ? 'Another tab changed the notebook. Download your writing or explicitly load the saved version.'
            : 'Notebook could not be saved. Your writing is retained in this tab; retry or download before leaving.',
        );
        return;
      }
      raw.current = JSON.stringify(value);
      setRemember(true);
      setDirty(false);
      setNotice('Notebook saved in this browser.');
    } catch {
      setNotice(
        'Browser storage is blocked. Your writing stays in this tab; download before leaving.',
      );
    }
  }
  useEffect(() => {
    if (!remember || !dirty || conflict) return;
    const timer = setTimeout(save, 500);
    return () => clearTimeout(timer);
  }, [value, remember, dirty, conflict]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === notebookKey || event.key === null) {
        setConflict(true);
        setNotice(
          'Notebook changed in another tab. Current writing is retained; download it before loading the saved version.',
        );
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('storage', changed);
    window.addEventListener('beforeunload', leaving);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('beforeunload', leaving);
    };
  }, [dirty]);
  function edit(id: string, patch: Partial<LearningReflection>) {
    setValue((previous) => editNotebook(previous, id, patch));
    setDirty(true);
    setNotice(
      conflict
        ? 'Writing retained in this tab. Resolve the conflict before saving.'
        : remember
          ? 'Saving notebook…'
          : 'Writing retained in this tab. Keep or download it before leaving.',
    );
  }
  function replace(next: ReturnType<typeof emptyNotebook>) {
    setValue(next);
    setDirty(true);
    setNotice('Loaded reflections into this tab.');
  }
  function reset() {
    if (
      !window.confirm(
        'Delete this path’s reflection notebook from this browser and tab? Step progress, video notes and Library saves stay unchanged. Download your record first if needed.',
      )
    )
      return;
    try {
      const stored = readNotebook(window.localStorage);
      if (saveNotebook(window.localStorage, null, stored.raw) !== 'saved')
        throw new Error();
      raw.current = null;
      setValue(emptyNotebook());
      setRemember(false);
      setDirty(false);
      setConflict(false);
      setNotice(
        'Notebook cleared. Step progress and other browser data were retained.',
      );
    } catch {
      setNotice('Notebook could not be cleared. Current writing is retained.');
    }
  }
  return {
    value,
    ready,
    remember,
    dirty,
    conflict,
    notice,
    edit,
    replace,
    save,
    reset,
    load,
  };
}
