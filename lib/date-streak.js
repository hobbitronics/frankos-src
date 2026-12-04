// Shared by harness/baseline-stats.js and lib/persona-stats.js -- both
// track "which calendar days had activity" the same way and need the
// same streak math, so it lives here once instead of twice.

function todayStr(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

// How many days in a row, ending today or yesterday, appear in
// activityDates. Counting from yesterday too (not just today) means a
// streak started yesterday doesn't look broken again until a full day
// with no activity at all has passed.
function computeStreak(activityDates) {
  const set = new Set(activityDates);
  const cursor = new Date();
  if (!set.has(todayStr(cursor))) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (set.has(todayStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

module.exports = { todayStr, computeStreak };
