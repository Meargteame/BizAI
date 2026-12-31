import test from 'node:test';
import assert from 'node:assert';
import { ethiopianTime, ethiopianTimeInEnglish, openStatus, shopClock, weekdayOf } from '../../src/lib/ethiopianTime.js';

test('the AI gets the Ethiopian clock in Amharic', () => {
  const expected = {
    '00:00': 'ሌሊት 6:00', '03:00': 'ሌሊት 9:00', '06:00': 'ጠዋት 12:00', '08:30': 'ጠዋት 2:30',
    '12:00': 'ከሰዓት 6:00', '18:00': 'ማታ 12:00', '24:00': 'ሌሊት 6:00', 9: 'ጠዋት 3:00', late: 'late',
  };
  for (const [time, text] of Object.entries(expected)) assert.equal(ethiopianTime(time), text);
});

test('customers read the Ethiopian clock in English', () => {
  assert.equal(ethiopianTimeInEnglish('09:00'), '3:00 in the morning, Ethiopian time');
  assert.equal(ethiopianTimeInEnglish('03:00'), '9:00 at night, Ethiopian time');
  assert.equal(ethiopianTimeInEnglish('14:15'), '8:15 in the afternoon, Ethiopian time');
  assert.equal(ethiopianTimeInEnglish('19:00'), '1:00 in the evening, Ethiopian time');
});

test('the shop clock is the one in Ethiopia', () => {
  assert.deepEqual(shopClock(new Date('2027-01-01T21:30:00Z')), { day: 'Saturday', time: '00:30' });
});

test('a date has a weekday, and an empty one has none', () => {
  assert.equal(weekdayOf('2027-01-01'), 'Friday');
  assert.equal(weekdayOf('2027-01-03'), 'Sunday');
  assert.equal(weekdayOf(''), undefined);
});

const at = (hours, day, time) => openStatus(hours, { day, time });

test('open and closed on an ordinary day', () => {
  const hours = { monday: { open: '08:00', close: '18:00' }, sunday: { open: '08:00', close: '18:00', closed: true } };
  assert.deepEqual(at(hours, 'Monday', '07:59'), { open: false, text: 'Opens at 08:00' });
  assert.deepEqual(at(hours, 'Monday', '08:00'), { open: true, text: 'Open until 18:00' });
  assert.deepEqual(at(hours, 'Monday', '18:00'), { open: false, text: 'Closed now' });
  assert.deepEqual(at(hours, 'Sunday', '10:00'), { open: false, text: 'Closed today' });
  assert.equal(at(hours, 'Tuesday', '10:00'), null);
  assert.equal(at(null, 'Monday', '10:00'), null);
});

test('after midnight the evening before counts', () => {
  const hours = {
    thursday: { closed: true }, friday: { open: '18:00', close: '02:00' }, saturday: { closed: true },
    sunday: { open: '18:00', close: '02:00' }, // the week turns over on Monday
  };
  assert.deepEqual(at(hours, 'Friday', '01:00'), { open: false, text: 'Opens at 18:00' });
  assert.deepEqual(at(hours, 'Friday', '23:00'), { open: true, text: 'Open until 02:00' });
  assert.deepEqual(at(hours, 'Saturday', '01:00'), { open: true, text: 'Open until 02:00' });
  assert.deepEqual(at(hours, 'Saturday', '02:00'), { open: false, text: 'Closed today' });
  assert.deepEqual(at(hours, 'Monday', '01:00'), { open: true, text: 'Open until 02:00' });
  assert.equal(at(hours, 'Monday', '03:00'), null);
});
