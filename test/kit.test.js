const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const K = require('../kit.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function synth(sec, sr, loud) { // loud: [[from,to,amp]]
  const a = new Float32Array(sec * sr);
  for (let i = 0; i < a.length; i++) {
    const t = i / sr; let amp = 0.02;
    for (const [f, e, v] of loud) if (t >= f && t < e) amp = v;
    a[i] = amp * Math.sin(2 * Math.PI * 220 * t);
  }
  return a;
}

test('RMS: 0.5초 단위, 무음은 -100dB, 사인 0.5는 약 -9dB', () => {
  const sr = 8000, db = K.rmsBins(new Float32Array(sr * 2), sr, 0.5);
  assert.deepStrictEqual(db, [-100, -100, -100, -100]);
  const s = K.rmsBins(synth(1, sr, [[0, 1, 0.5]]), sr, 0.5);
  assert.ok(Math.abs(s[0] - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.2);
});

test('하이라이트: 큰 소리 구간이 클립 안에, 앞쪽에 도입부를 두고 들어감', () => {
  const sr = 8000, db = K.rmsBins(synth(120, sr, [[30, 36, 0.5], [80, 84, 0.4]]), sr, 0.5);
  const clips = K.pickHighlights(K.scoreBins(db, 0.5), { clipSec: 15, count: 3, db });
  assert.strictEqual(clips.length, 2, '밋밋한 구간은 버림');
  assert.ok(clips[0].start <= 30 && clips[0].end >= 36, JSON.stringify(clips[0]));
  assert.ok(clips[0].start >= 22, '도입부가 너무 길지 않음');
  assert.ok(clips[1].start <= 80 && clips[1].end >= 84);
  for (const c of clips) assert.strictEqual(c.end - c.start, 15);
});

test('하이라이트: 겹치지 않고 시간순, 요청 개수 이하', () => {
  const sr = 4000, db = K.rmsBins(synth(300, sr, [[20, 25, .5], [70, 75, .5], [140, 146, .5], [200, 205, .5], [260, 266, .5]]), sr, 0.5);
  const clips = K.pickHighlights(K.scoreBins(db, 0.5), { clipSec: 30, count: 3, db });
  assert.strictEqual(clips.length, 3);
  for (let i = 1; i < clips.length; i++) assert.ok(clips[i].start >= clips[i - 1].end);
});

test('짧은 영상·빈 입력', () => {
  assert.deepStrictEqual(K.pickHighlights([], { clipSec: 30 }), []);
  const r = K.pickHighlights([0.1, 0.2, 0.3], { clipSec: 30, binSec: 0.5 });
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].end, 1.5);
});

test('자막 파싱: SRT·VTT, 태그 제거', () => {
  const srt = '1\n00:00:12,000 --> 00:00:15,500\n이거 모르면 <b>진짜</b> 손해예요\n\n2\n00:01:00,000 --> 00:01:02,000\n안녕하세요';
  const s = K.parseSubs(srt);
  assert.strictEqual(s.length, 2);
  assert.strictEqual(s[0].start, 12); assert.strictEqual(s[0].end, 15.5);
  assert.strictEqual(s[0].text, '이거 모르면 진짜 손해예요');
  const v = K.parseSubs('WEBVTT\n\n00:05.000 --> 00:07.250\n무료로 3가지?');
  assert.strictEqual(v[0].start, 5); assert.strictEqual(v[0].end, 7.25);
});

test('자막 점수: 훅 단어 구간이 선택됨', () => {
  const sc = new Array(240).fill(0.1); // 120초, 소리 평평
  const subs = K.parseSubs('1\n00:01:30,000 --> 00:01:34,000\n진짜 꿀팁 3가지, 이거 모르면 손해?');
  const b = K.addSubBoost(sc, subs, 0.5);
  const clips = K.pickHighlights(b.scores, { clipSec: 15, count: 1, why: b.why });
  assert.ok(clips[0].start <= 90 && clips[0].end >= 94, JSON.stringify(clips[0]));
  assert.match(clips[0].reasons.join(' '), /꿀팁/);
  assert.deepStrictEqual(K.textScore('안녕하세요').hits, []);
});

test('ffmpeg 명령: 시간·길이·세로 1080x1920, 따옴표 제거', () => {
  const c = K.ffmpegCmd('my "video".mp4', { start: 75.5, end: 105.5 }, 2);
  assert.match(c, /^ffmpeg -ss 00:01:15\.5 -i "my video\.mp4" -t 30\.0 /);
  assert.match(c, /scale=1080:1920/); assert.match(c, /"short-2\.mp4"$/);
  assert.strictEqual(K.fmt(75.5), '01:15.5');
});

test('세로 자르기 좌표: 16:9 → 가운데 9:16, 세로 영상은 그대로', () => {
  const r = K.cropRect(1920, 1080);
  assert.ok(Math.abs(r.sw - 607.5) < 0.01 && r.sh === 1080 && Math.abs(r.sx - 656.25) < 0.01);
  const v = K.cropRect(1080, 1920);
  assert.deepStrictEqual(v, { sx: 0, sy: 0, sw: 1080, sh: 1920 });
});

test('개인정보: 입력을 보내는 코드·저장 기능·외부 스크립트 없음', () => {
  const all = read('index.html') + read('kit.js');
  for (const bad of [/fetch\(/, /sendBeacon/, /WebSocket/, /localStorage/, /sessionStorage/, /document\.cookie/, /indexedDB/, /\.send\(\s*[^)\s]/]) assert.doesNotMatch(all, bad, String(bad));
  assert.match(read('index.html'), /x\.open\('GET', 'sample\.mp4'\)/, 'XHR은 같은 저장소 샘플 GET 하나뿐');
  assert.strictEqual((all.match(/XMLHttpRequest/g) || []).length, 1);
  assert.doesNotMatch(read('index.html'), /<script[^>]+src="https?:/);
  assert.doesNotMatch(read('index.html'), /<link[^>]+href="https?:/);
});

test('원작 표기·금지어', () => {
  const h = read('index.html'), r = read('README.md');
  assert.match(h, /github\.com\/zhouxiaoka\/autoclip/); assert.match(h, /MIT/);
  assert.match(r, /github\.com\/zhouxiaoka\/autoclip/);
  for (const f of ['index.html', 'kit.js', 'README.md', 'package.json', 'LICENSE']) assert.doesNotMatch(read(f), /파른|Kyunghwan|Sohn/i, f);
  for (const c of ['#F6ECE1', '#FFFBF6', '#C9644C', '#A94832', '#1A1917']) assert.ok(h.includes(c), c);
});

test('샘플 영상: 실제 디코드해서 18~24초·41~45초 큰 소리를 찾음 (ffmpeg 있을 때)', (t) => {
  let pcm;
  try { pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', path.join(__dirname, '..', 'sample.mp4'), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1 << 26 }); }
  catch (e) { t.skip('ffmpeg 없음'); return; }
  const a = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
  const db = K.rmsBins(a, 16000, 0.5);
  const clips = K.pickHighlights(K.scoreBins(db, 0.5), { clipSec: 15, count: 3, db });
  assert.strictEqual(clips.length, 2);
  assert.ok(clips[0].start <= 18 && clips[0].end >= 24, JSON.stringify(clips));
  assert.ok(clips[1].start <= 41 && clips[1].end >= 45, JSON.stringify(clips));
});
