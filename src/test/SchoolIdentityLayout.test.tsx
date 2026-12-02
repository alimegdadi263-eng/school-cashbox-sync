import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import AppLayout from "@/components/AppLayout";

vi.mock("@/components/AppSidebar", () => ({ default: () => null }));
vi.mock("@/hooks/useSchoolIdentity", () => ({
  useSchoolIdentity: () => ({ name: "مدرسة الاختبار", principal: "مدير الاختبار" }),
}));

it("shows the school and principal on the restricted secretary landing page", () => {
  render(<MemoryRouter initialEntries={["/secretary"]}>
    <AppLayout><h1>السكرتير</h1></AppLayout>
  </MemoryRouter>);
  expect(screen.getByRole("region", { name: "هوية المدرسة" })).toHaveTextContent("مدرسة الاختبار");
  expect(screen.getByText(/مدير الاختبار/)).toBeInTheDocument();
});
