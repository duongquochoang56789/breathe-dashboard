import assert from 'node:assert/strict';
import './public/voice-input.js';

const instances = [];

class FakeRecognition {
  constructor() {
    this.lang = '';
    this.started = 0;
    this.stopped = 0;
    this.aborted = 0;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    instances.push(this);
  }

  start() {
    this.started += 1;
  }

  stop() {
    this.stopped += 1;
  }

  abort() {
    this.aborted += 1;
  }
}

const resultEvent = (transcript, isFinal) => {
  const item = [{ transcript, confidence: 0.9 }];
  item.isFinal = isFinal;
  return { resultIndex: 0, results: [item] };
};

const makeControl = () => {
  const texts = [];
  const statuses = [];
  let ended = 0;
  const control = globalThis.BreatheVoice.create(FakeRecognition, {
    onText: (text) => texts.push(text),
    onStatus: (status) => statuses.push(status),
    onEnd: () => {
      ended += 1;
    },
  });
  return { control, texts, statuses, getEnded: () => ended };
};

assert.equal(typeof globalThis.BreatheVoice?.create, 'function');

{
  const { control, texts } = makeControl();
  assert.equal(typeof control.start, 'function');
  assert.equal(typeof control.stop, 'function');
  assert.equal(typeof control.cancel, 'function');

  control.start();
  assert.equal(instances.length, 1);
  const recognition = instances[0];
  assert.equal(recognition.started, 1);
  assert.equal(recognition.lang, 'vi-VN');

  recognition.onresult(resultEvent('xin chào', false));
  recognition.onresult(resultEvent('xin chào', true));
  await Promise.resolve();
  assert.deepEqual(texts, ['xin chào'], 'final transcript should replace interim without duplication');

  control.stop();
  assert.equal(recognition.stopped, 1);
}

{
  const { control, texts, statuses, getEnded } = makeControl();
  control.start();
  const recognition = instances.at(-1);
  control.cancel();
  assert.equal(recognition.aborted, 1, 'cancel should abort recognition');
  await Promise.resolve();

  const stale = {
    texts: texts.length,
    statuses: statuses.length,
    ended: getEnded(),
  };
  recognition.onresult(resultEvent('stale text', true));
  recognition.onerror({ error: 'not-allowed' });
  recognition.onend();
  await Promise.resolve();

  assert.equal(texts.length, stale.texts, 'stale result after cancel must be ignored');
  assert.equal(statuses.length, stale.statuses, 'stale error after cancel must be ignored');
  assert.equal(getEnded(), stale.ended, 'stale end after cancel must be ignored');
}

{
  const { control, statuses } = makeControl();
  control.start();
  instances.at(-1).onerror({ error: 'not-allowed' });
  await Promise.resolve();
  const status = statuses.at(-1);
  assert.equal(typeof status, 'string');
  assert.ok(status.trim().length > 0, 'not-allowed must report a nonempty helpful status');
}

console.log('voice input tests passed');
