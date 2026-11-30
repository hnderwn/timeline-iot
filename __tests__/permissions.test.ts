import { describe, expect, it } from "vitest";
import {
  canDeleteWorkPackages,
  canEditWorkPackages,
  canManageAdminSettings,
  canPostComments,
  canViewWorkspace,
} from "@/lib/auth/permissions";

describe("RBAC permissions (3 levels: ADMIN, MEMBER, VIEWER)", () => {
  it("grants full permissions to ADMIN", () => {
    expect(canViewWorkspace("ADMIN")).toBe(true);
    expect(canEditWorkPackages("ADMIN")).toBe(true);
    expect(canDeleteWorkPackages("ADMIN")).toBe(true);
    expect(canPostComments("ADMIN")).toBe(true);
    expect(canManageAdminSettings("ADMIN")).toBe(true);
  });

  it("grants view, edit, and comment permissions to MEMBER without admin settings", () => {
    expect(canViewWorkspace("MEMBER")).toBe(true);
    expect(canEditWorkPackages("MEMBER")).toBe(true);
    expect(canDeleteWorkPackages("MEMBER")).toBe(true);
    expect(canPostComments("MEMBER")).toBe(true);
    expect(canManageAdminSettings("MEMBER")).toBe(false);
  });

  it("restricts VIEWER to read-only access", () => {
    expect(canViewWorkspace("VIEWER")).toBe(true);
    expect(canEditWorkPackages("VIEWER")).toBe(false);
    expect(canDeleteWorkPackages("VIEWER")).toBe(false);
    expect(canPostComments("VIEWER")).toBe(false);
    expect(canManageAdminSettings("VIEWER")).toBe(false);
  });
});
