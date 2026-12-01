import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { TimetableProvider, useTimetable } from "./TimetableContext";
import { timetableStorageKey, canBackUpTimetableKey } from "@/lib/timetableStorage";

function TeacherNames() {
  const { teachers } = useTimetable();
  return <p>{teachers.map((teacher) => teacher.name).join(", ") || "لا معلمين"}</p>;
}

it("uses only the signed-in school's teachers and ignores ambiguous legacy data", async () => {
  localStorage.clear();
  localStorage.setItem("school_timetable_data", JSON.stringify({ teachers: [{ name: "اسم قديم مختلط" }] }));
  localStorage.setItem(timetableStorageKey("a", "school_timetable_data"), JSON.stringify({ teachers: [{ name: "معلم المدرسة الأولى" }] }));
  localStorage.setItem(timetableStorageKey("b", "school_timetable_data"), JSON.stringify({ teachers: [{ name: "معلم المدرسة الثانية" }] }));
  const view = render(<TimetableProvider accountId="a"><TeacherNames /></TimetableProvider>);
  await screen.findByText("معلم المدرسة الأولى");
  view.rerender(<TimetableProvider accountId="b"><TeacherNames /></TimetableProvider>);
  await screen.findByText("معلم المدرسة الثانية");
  expect(screen.queryByText("معلم المدرسة الأولى")).not.toBeInTheDocument();
  view.rerender(<TimetableProvider accountId="c"><TeacherNames /></TimetableProvider>);
  await screen.findByText("لا معلمين");
  expect(screen.queryByText("اسم قديم مختلط")).not.toBeInTheDocument();
  expect(canBackUpTimetableKey("school_timetable_data", "c")).toBe(false);
  expect(canBackUpTimetableKey(timetableStorageKey("a", "school_timetable_data"), "b")).toBe(false);
  expect(canBackUpTimetableKey(timetableStorageKey("b", "school_timetable_data"), "b")).toBe(true);
});
