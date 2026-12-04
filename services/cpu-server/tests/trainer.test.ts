import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { loadConfig } from '../src/config.ts';
import { startTrainer } from '../src/trainer.ts';

function setup({ enabled = true, reports = 0, trained = 0 } = {}) {
    const base = loadConfig({});
    const config = { ...base, training: { ...base.training, enabled, minNewReports: 5, intervalMinutes: 60 } };
    const state = { reports, trained, finished: 0, jobs: [] as (EventEmitter & { killed?: boolean })[] };
    const store = { reportCount: () => state.reports, training: () => ({ trainedReports: state.trained, runs: [] }) };
    const start = () => {
        const job = Object.assign(new EventEmitter(), { kill() { job.killed = true; return true; } }) as EventEmitter & { killed?: boolean; kill(): boolean };
        state.jobs.push(job);
        return job as unknown as ChildProcess;
    };
    const trainer = startTrainer({ config, store, onFinished: () => { state.finished++; }, start });
    return { trainer, state };
}

test('trainer: a run starts only once enough new matches are waiting, and never two at once', () => {
    const { trainer, state } = setup({ reports: 14, trained: 10 });
    assert.equal(state.jobs.length, 0, 'four new matches are not enough');
    state.reports = 15;
    trainer.check();
    trainer.check();
    assert.equal(state.jobs.length, 1);
    assert.equal(trainer.running(), true);
    state.jobs[0].emit('exit', 0);
    assert.equal(trainer.running(), false);
    assert.equal(state.finished, 1);
    trainer.stop();
});

test('trainer: with enough matches at startup it starts at once; stopping ends the run', () => {
    const { trainer, state } = setup({ reports: 5 });
    assert.equal(state.jobs.length, 1);
    trainer.stop();
    assert.equal(state.jobs[0].killed, true);
});

test('trainer: with training off nothing starts', () => {
    const { trainer, state } = setup({ enabled: false, reports: 100 });
    trainer.check();
    assert.equal(state.jobs.length, 0);
    trainer.stop();
});
