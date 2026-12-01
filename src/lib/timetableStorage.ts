const prefix = "school-timetable/";

const legacyKeys = new Set([
  "school_timetable_data", "school_timetable_pair_double",
  "school_timetable_activity_periods", "school_timetable_constraints",
  "school_timetable_snapshots", "school_saved_branches", "school_custom_subjects",
]);

export function timetableStorageKey(accountId: string, key: string) {
  return prefix + accountId + "/" + key;
}

export function canBackUpTimetableKey(key: string, accountId: string) {
  if (legacyKeys.has(key)) return false;
  return !key.startsWith(prefix) || key.startsWith(prefix + accountId + "/");
}
