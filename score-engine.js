/**
 * SidaDesk — Integer Score Generation, Validation & CSV Engine (v1.7)
 * Author: Mohammadrasoul Mohammadi (mohammadimr6156)
 *
 * Strictly enforces integer scores in [1, 20] for Teacher Score Entry:
 * 1. Fixed Score Mode: assigns a single validated integer (1..20) to every eligible student.
 * 2. Smart Random Range + Target Mean Mode: generates natural, realistic integer scores
 *    within [min, max] (1 <= min <= max <= 20) whose class average matches targetAvg
 *    as closely as mathematically possible with integers (within +/- 0.5 / N).
 * 3. Automatic exact sumScore and average calculation per class & period.
 * 4. UTF-8 BOM CSV export compatible with Persian Microsoft Excel.
 */
(function (root) {
  'use strict';

  const MIN_ALLOWED_SCORE = 1;
  const MAX_ALLOWED_SCORE = 20;

  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function toEnglishDigits(str) {
    return String(str ?? '')
      .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  }

  function parseStrictIntegerScore(raw) {
    const clean = toEnglishDigits(raw).trim();
    if (!/^\d+$/.test(clean)) return null;
    const num = Number(clean);
    if (!Number.isInteger(num) || num < MIN_ALLOWED_SCORE || num > MAX_ALLOWED_SCORE) {
      return null;
    }
    return num;
  }

  function parseTargetAverage(raw) {
    const clean = toEnglishDigits(raw).replace('/', '.').trim();
    if (!/^\d+(\.\d+)?$/.test(clean)) return null;
    const num = parseFloat(clean);
    if (!Number.isFinite(num) || num < MIN_ALLOWED_SCORE || num > MAX_ALLOWED_SCORE) {
      return null;
    }
    return num;
  }

  function validateGenerationConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') {
      return { ok: false, error: 'تنظیمات نمره‌دهی نامعتبر است.' };
    }

    if (cfg.mode === 'fixed') {
      const score = parseStrictIntegerScore(cfg.fixedScore);
      if (score === null) {
        return { ok: false, error: 'نمره ثابت باید یک عدد صحیح بین 1 تا 20 باشد.' };
      }
      return { ok: true, mode: 'fixed', fixedScore: score };
    }

    if (cfg.mode === 'random') {
      const min = parseStrictIntegerScore(cfg.minScore);
      const max = parseStrictIntegerScore(cfg.maxScore);
      const targetAvg = parseTargetAverage(cfg.targetAvg);

      if (min === null) {
        return { ok: false, error: 'حداقل نمره باید یک عدد صحیح بین 1 تا 20 باشد.' };
      }
      if (max === null) {
        return { ok: false, error: 'حداکثر نمره باید یک عدد صحیح بین 1 تا 20 باشد.' };
      }
      if (min > max) {
        return { ok: false, error: 'حداقل نمره نمی‌تواند از حداکثر نمره بیشتر باشد.' };
      }
      if (targetAvg === null) {
        return { ok: false, error: 'میانگین هدف باید عددی بین 1 تا 20 باشد.' };
      }
      if (targetAvg < min || targetAvg > max) {
        return {
          ok: false,
          error: `میانگین هدف (${targetAvg}) باید داخل بازه حداقل (${min}) تا حداکثر (${max}) باشد.`
        };
      }
      return { ok: true, mode: 'random', minScore: min, maxScore: max, targetAvg };
    }

    return { ok: false, error: 'حالت تولید نمره ناشناخته است.' };
  }

  function shuffleInPlace(arr, rng = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function sampleTriangularInt(min, max, modeVal, rng = Math.random) {
    if (min === max) return min;
    const low = min - 0.499;
    const high = max + 0.499;
    const c = Math.max(low, Math.min(high, modeVal));
    const u = rng();
    const fc = (c - low) / (high - low);
    let val;
    if (u < fc) {
      val = low + Math.sqrt(u * (high - low) * (c - low));
    } else {
      val = high - Math.sqrt((1 - u) * (high - low) * (high - c));
    }
    return Math.max(min, Math.min(max, Math.round(val)));
  }

  function generateScores(count, config, rng = Math.random) {
    const valid = validateGenerationConfig(config);
    if (!valid.ok) {
      throw new Error(valid.error);
    }

    const n = Number(count) || 0;
    if (n <= 0) {
      return { scores: [], sum: 0, average: 0, min: null, max: null };
    }

    let scores = [];

    if (valid.mode === 'fixed') {
      scores = new Array(n).fill(valid.fixedScore);
    } else {
      const { minScore, maxScore, targetAvg } = valid;
      const targetSum = Math.max(n * minScore, Math.min(n * maxScore, Math.round(n * targetAvg)));

      for (let i = 0; i < n; i++) {
        scores.push(sampleTriangularInt(minScore, maxScore, targetAvg, rng));
      }

      let currentSum = scores.reduce((acc, s) => acc + s, 0);
      let safety = n * (maxScore - minScore + 2) * 4;

      while (currentSum !== targetSum && safety-- > 0) {
        const diff = targetSum - currentSum;
        const step = diff > 0 ? 1 : -1;

        const candidates = [];
        for (let i = 0; i < n; i++) {
          const nextVal = scores[i] + step;
          if (nextVal >= minScore && nextVal <= maxScore) {
            const weight = step > 0 ? Math.max(1, targetAvg - scores[i] + 2) : Math.max(1, scores[i] - targetAvg + 2);
            candidates.push({ idx: i, weight });
          }
        }
        if (candidates.length === 0) break;

        const totalWeight = candidates.reduce((a, c) => a + c.weight, 0);
        let pick = rng() * totalWeight;
        let chosenIdx = candidates[candidates.length - 1].idx;
        for (const c of candidates) {
          pick -= c.weight;
          if (pick <= 0) {
            chosenIdx = c.idx;
            break;
          }
        }

        scores[chosenIdx] += step;
        currentSum += step;
      }

      shuffleInPlace(scores, rng);
    }

    let sum = 0;
    let actualMin = Infinity;
    let actualMax = -Infinity;
    for (const s of scores) {
      if (!Number.isInteger(s) || s < MIN_ALLOWED_SCORE || s > MAX_ALLOWED_SCORE) {
        throw new Error(`خطای داخلی اعتبارسنجی نمره: مقدار نامعتبر ${s}`);
      }
      sum += s;
      if (s < actualMin) actualMin = s;
      if (s > actualMax) actualMax = s;
    }

    return {
      scores,
      sum,
      average: Number((sum / n).toFixed(2)),
      min: actualMin,
      max: actualMax
    };
  }

  function computeSidaSum(values) {
    const SPECIAL_CODES = new Set([90, 91, 92, 97, 98]);
    let sum = 0;
    let count = 0;
    for (const raw of values || []) {
      if (raw === null || raw === undefined || raw === '') continue;
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) continue;
      if (SPECIAL_CODES.has(num)) continue;
      sum = Number((sum + num).toFixed(2));
      count++;
    }
    return {
      sum,
      count,
      average: count > 0 ? Number((sum / count).toFixed(2)) : 0
    };
  }

  function escapeCsvCell(val) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function buildUtf8BomCsv(headers, rows) {
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const row of rows) {
      lines.push(row.map(escapeCsvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  const api = {
    MIN_ALLOWED_SCORE,
    MAX_ALLOWED_SCORE,
    toEnglishDigits,
    parseStrictIntegerScore,
    parseTargetAverage,
    validateGenerationConfig,
    generateScores,
    computeSidaSum,
    buildUtf8BomCsv
  };

  root.SidaScoreEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
