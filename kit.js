/* 쇼츠 하이라이트 찾기 — 순수 로직 (브라우저·Node 공용, 네트워크 없음)
 * 원리: AutoClip(zhouxiaoka/autoclip, MIT)이 자막+AI로 하이라이트를 고르는 흐름을
 * 브라우저 안에서 규칙으로 흉내 낸 것. AutoClip 코드를 가져오지 않은 별도 구현. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HOOK_WORDS = ['진짜', '대박', '비밀', '꿀팁', '핵심', '방법', '실수', '무료', '중요', '결론',
    '처음', '최고', '충격', '반전', '공개', '정리', '이유', '절대', '꼭', '돈', '수익', '하지 마', '몰랐'];

  /** 샘플 배열 → binSec 간격 RMS(dBFS). 무음은 -100 */
  function rmsBins(samples, sampleRate, binSec) {
    binSec = binSec || 0.5;
    var size = Math.max(1, Math.round(sampleRate * binSec));
    var n = Math.floor(samples.length / size), out = new Array(n);
    for (var b = 0; b < n; b++) {
      var s = 0, o = b * size;
      for (var i = 0; i < size; i++) { var v = samples[o + i]; s += v * v; }
      var r = Math.sqrt(s / size);
      out[b] = r > 1e-5 ? 20 * Math.log10(r) : -100;
    }
    return out;
  }

  function median(a) {
    if (!a.length) return 0;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function norm01(a) {
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
    var d = hi - lo;
    return a.map(function (v) { return d > 1e-9 ? (v - lo) / d : 0; });
  }

  /** 구간별 점수: 소리 크기(60%) + 직전 6초보다 커진 정도(40%) */
  function scoreBins(db, binSec) {
    binSec = binSec || 0.5;
    var floor = Math.max(-60, median(db) - 20);
    var clipped = db.map(function (v) { return Math.max(v, floor); });
    var look = Math.max(1, Math.round(6 / binSec)), rise = new Array(clipped.length);
    for (var i = 0; i < clipped.length; i++) {
      var prev = clipped.slice(Math.max(0, i - look), i);
      rise[i] = prev.length ? Math.max(0, clipped[i] - median(prev)) : 0;
    }
    var L = norm01(clipped), R = norm01(rise);
    return L.map(function (v, i) { return 0.6 * v + 0.4 * R[i]; });
  }

  function parseTime(t) {
    var m = /^(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/.exec(t.trim());
    if (!m) return NaN;
    return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / Math.pow(10, m[4].length);
  }

  /** SRT/VTT 텍스트 → [{start,end,text}] */
  function parseSubs(text) {
    var out = [], blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/);
    blocks.forEach(function (b) {
      var lines = b.split('\n').filter(function (l) { return l.trim() !== ''; });
      for (var i = 0; i < lines.length; i++) {
        var m = /([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[i]);
        if (m) {
          var s = m[1].split(':').length === 2 ? '0:' + m[1] : m[1];
          var e = m[2].split(':').length === 2 ? '0:' + m[2] : m[2];
          var st = parseTime(s), en = parseTime(e);
          var tx = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
          if (!isNaN(st) && !isNaN(en) && en > st) out.push({ start: st, end: en, text: tx });
          break;
        }
      }
    });
    return out;
  }

  /** 자막 한 줄의 「궁금하게 만드는」 정도: 질문·감탄·숫자·훅 단어 */
  function textScore(t) {
    var s = 0, hits = [];
    if (/[?？]/.test(t)) { s += 1; hits.push('질문'); }
    if (/[!！]/.test(t)) { s += 0.6; hits.push('감탄'); }
    if (/\d/.test(t)) { s += 0.6; hits.push('숫자'); }
    HOOK_WORDS.forEach(function (w) { if (t.indexOf(w) >= 0) { s += 1; hits.push(w); } });
    return { score: s, hits: hits };
  }

  /** 자막 점수를 bin에 더함(최대 +0.5) */
  function addSubBoost(scores, subs, binSec) {
    binSec = binSec || 0.5;
    var out = scores.slice(), why = scores.map(function () { return []; });
    subs.forEach(function (c) {
      var r = textScore(c.text); if (!r.score) return;
      var boost = Math.min(0.5, r.score * 0.15);
      for (var b = Math.floor(c.start / binSec); b < Math.ceil(c.end / binSec) && b < out.length; b++) {
        out[b] += boost; why[b] = why[b].concat(r.hits);
      }
    });
    return { scores: out, why: why };
  }

  /** 길이 clipSec 창을 밀며 합이 큰 순서로 겹치지 않게 n개 고름. 시작점은 ±2초 안의 조용한 곳으로 당김 */
  function pickHighlights(scores, opts) {
    opts = opts || {};
    var binSec = opts.binSec || 0.5, clipSec = opts.clipSec || 30, n = opts.count || 3;
    var db = opts.db || null, why = opts.why || null;
    var w = Math.max(1, Math.round(clipSec / binSec));
    if (scores.length < w) return scores.length ? [{ start: 0, end: scores.length * binSec, score: 1, reasons: ['영상이 클립보다 짧아요'] }] : [];
    // 하이라이트가 클립 앞쪽 40% 지점에 오도록 가중(앞에 짧은 도입, 뒤에 여운)
    var wt = [], wsum = 0;
    for (var j0 = 0; j0 < w; j0++) { var x = 1 - 0.3 * Math.abs(j0 / w - 0.4) / 0.6; wt.push(x); wsum += x; }
    var cand = [];
    for (var s = 0; s + w <= scores.length; s++) {
      var v = 0;
      for (var j1 = 0; j1 < w; j1++) v += scores[s + j1] * wt[j1];
      cand.push({ s: s, v: v / wsum });
    }
    cand.sort(function (a, b) { return b.v - a.v; });
    var picked = [], top = cand.length ? cand[0].v : 0;
    for (var k = 0; k < cand.length && picked.length < n; k++) {
      var c = cand[k];
      if (c.v < top * 0.35) break; // 너무 밋밋한 구간은 버림
      var clash = picked.some(function (p) { return c.s < p.s + w && p.s < c.s + w; });
      if (!clash) picked.push(c);
    }
    var snap = Math.round(2 / binSec);
    return picked.map(function (p) {
      var st = p.s;
      if (db) {
        var best = st;
        for (var j = Math.max(0, p.s - snap); j <= Math.min(scores.length - w, p.s + snap); j++) if (db[j] < db[best] - 1) best = j;
        st = best;
      }
      var reasons = [], peak = 0, rset = {};
      for (var q = st; q < st + w; q++) {
        if (scores[q] > peak) peak = scores[q];
        if (why && why[q]) why[q].forEach(function (h) { rset[h] = 1; });
      }
      reasons.push(peak > 0.75 ? '소리가 확 커지는 순간이 있어요' : '평균보다 소리·말이 많아요');
      var kw = Object.keys(rset);
      if (kw.length) reasons.push('자막: ' + kw.slice(0, 5).join('·'));
      return { start: st * binSec, end: (st + w) * binSec, score: Math.round(p.v * 100) / 100, reasons: reasons };
    }).sort(function (a, b) { return a.start - b.start; });
  }

  function fmt(sec) {
    sec = Math.max(0, sec);
    var m = Math.floor(sec / 60), s = sec - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function hms(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = (sec % 60).toFixed(1);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /** 내 컴퓨터에서 같은 구간을 세로 1080×1920으로 자르는 ffmpeg 명령 */
  function ffmpegCmd(input, clip, idx) {
    var safe = String(input || 'input.mp4').replace(/"/g, '');
    var out = 'short-' + (idx || 1) + '.mp4';
    return 'ffmpeg -ss ' + hms(clip.start) + ' -i "' + safe + '" -t ' + (clip.end - clip.start).toFixed(1) +
      ' -vf "crop=\'min(iw,ih*9/16)\':ih,scale=1080:1920" -c:v libx264 -crf 20 -c:a aac "' + out + '"';
  }

  /** 1080×1920 세로 화면에 가운데 자르기 좌표 */
  function cropRect(vw, vh) {
    var tw = Math.min(vw, vh * 9 / 16), th = tw * 16 / 9;
    if (th > vh) { th = vh; tw = th * 9 / 16; }
    return { sx: (vw - tw) / 2, sy: (vh - th) / 2, sw: tw, sh: th };
  }

  return { HOOK_WORDS: HOOK_WORDS, rmsBins: rmsBins, scoreBins: scoreBins, parseSubs: parseSubs, textScore: textScore,
    addSubBoost: addSubBoost, pickHighlights: pickHighlights, fmt: fmt, hms: hms, ffmpegCmd: ffmpegCmd, cropRect: cropRect, median: median };
});
