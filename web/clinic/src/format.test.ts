import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDaysIso, ageText, ageYears, bmi, fileNo, initials, money, parseAmount, phoneText } from './format.ts';

test('age in whole years, birthdays counted on the day', () => {
  assert.equal(ageYears('1980-06-15', '2026-06-14'), 45);
  assert.equal(ageYears('1980-06-15', '2026-06-15'), 46);
  assert.equal(ageText('1980-06-15', '2026-12-12', 'ar'), '46 سنة');
  assert.equal(ageText('2020-01-01', '2026-12-12', 'ar', true), '≈ 6 سنوات');
  assert.equal(ageText('2026-04-01', '2026-12-12', 'ar'), '8 أشهر');
  assert.equal(ageText('2026-11-10', '2026-12-12', 'ar'), 'شهر واحد');
  assert.equal(ageText('2026-12-02', '2026-12-12', 'ar'), '10 أيام');
  assert.equal(ageText('2024-06-01', '2026-12-12', 'ar'), 'سنتان');
  assert.equal(ageText('2026-11-30', '2026-12-12', 'ar'), '12 يومًا');
  assert.equal(ageText('1980-06-15', '2026-12-12', 'en'), '46 y');
  assert.equal(ageText(null, '2026-12-12', 'ar'), null);
});

test('file numbers, initials, BMI, phone groups, dates', () => {
  assert.equal(fileNo(123), '000123');
  assert.equal(initials('أحمد محمود الخطيب'), 'أا');
  assert.equal(initials('د. سامر الطبيب'), 'سا');
  assert.equal(initials('Layla'), 'L');
  assert.equal(bmi(82.5, 175), 26.9);
  assert.equal(bmi(null, 175), null);
  assert.equal(phoneText('0944123456'), '0944 123 456');
  assert.equal(phoneText('+963955000222'), '+963 955 000 222');
  assert.equal(addDaysIso('2026-12-28', 7), '2027-01-04');
});

test('amounts: what is typed (any digits, separators) and how it is shown', () => {
  assert.equal(parseAmount('50000'), 50000);
  assert.equal(parseAmount('50,000'), 50000);
  assert.equal(parseAmount('٥٠٬٠٠٠'), 50000);
  assert.equal(parseAmount(' 1 250 '), 1250);
  assert.equal(parseAmount(''), null);
  assert.ok(Number.isNaN(parseAmount('12.5')));
  assert.ok(Number.isNaN(parseAmount('-5')));
  assert.ok(Number.isNaN(parseAmount('abc')));
  assert.equal(money(75000, 'ar'), '75,000 ل.س');
  assert.equal(money(75000, 'en'), 'SYP 75,000');
});
