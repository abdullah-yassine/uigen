import { renderHook, act, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/actions", () => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("@/lib/anon-work-tracker", () => ({
  getAnonWorkData: vi.fn(),
  clearAnonWork: vi.fn(),
}));

vi.mock("@/actions/get-projects", () => ({
  getProjects: vi.fn(),
}));

vi.mock("@/actions/create-project", () => ({
  createProject: vi.fn(),
}));

import { signIn as signInAction, signUp as signUpAction } from "@/actions";
import { getAnonWorkData, clearAnonWork } from "@/lib/anon-work-tracker";
import { getProjects } from "@/actions/get-projects";
import { createProject } from "@/actions/create-project";
import { useAuth } from "@/hooks/use-auth";

const makeProject = (id: string) => ({
  id,
  name: "Test Project",
  messages: "[]",
  data: "{}",
  userId: "user-1",
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe("useAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAnonWorkData).mockReturnValue(null);
  });

  it("exposes signIn, signUp, and isLoading", () => {
    const { result } = renderHook(() => useAuth());
    expect(typeof result.current.signIn).toBe("function");
    expect(typeof result.current.signUp).toBe("function");
    expect(result.current.isLoading).toBe(false);
  });

  describe("signIn", () => {
    describe("on failure", () => {
      beforeEach(() => {
        vi.mocked(signInAction).mockResolvedValue({
          success: false,
          error: "Invalid credentials",
        });
      });

      it("returns the error result", async () => {
        const { result } = renderHook(() => useAuth());
        let returnValue: Awaited<ReturnType<typeof result.current.signIn>>;

        await act(async () => {
          returnValue = await result.current.signIn(
            "user@example.com",
            "wrong"
          );
        });

        expect(returnValue!).toEqual({
          success: false,
          error: "Invalid credentials",
        });
      });

      it("does not redirect", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "wrong");
        });

        expect(mockPush).not.toHaveBeenCalled();
      });

      it("resets isLoading to false", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "wrong");
        });

        expect(result.current.isLoading).toBe(false);
      });
    });

    describe("on success — with anon work containing messages", () => {
      const anonMessages = [{ role: "user", content: "Make a button" }];
      const anonFileData = { "/": { type: "directory" } };

      beforeEach(() => {
        vi.mocked(signInAction).mockResolvedValue({ success: true });
        vi.mocked(getAnonWorkData).mockReturnValue({
          messages: anonMessages,
          fileSystemData: anonFileData,
        });
        vi.mocked(createProject).mockResolvedValue(makeProject("anon-proj-1"));
      });

      it("returns the success result", async () => {
        const { result } = renderHook(() => useAuth());
        let returnValue: Awaited<ReturnType<typeof result.current.signIn>>;

        await act(async () => {
          returnValue = await result.current.signIn(
            "user@example.com",
            "password123"
          );
        });

        expect(returnValue!).toEqual({ success: true });
      });

      it("creates a project from the anon data", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(createProject).toHaveBeenCalledWith(
          expect.objectContaining({
            messages: anonMessages,
            data: anonFileData,
          })
        );
      });

      it("clears anonymous work after saving", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(clearAnonWork).toHaveBeenCalled();
      });

      it("redirects to the created project", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(mockPush).toHaveBeenCalledWith("/anon-proj-1");
      });

      it("does not fetch existing projects", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(getProjects).not.toHaveBeenCalled();
      });
    });

    describe("on success — with anon work but no messages", () => {
      beforeEach(() => {
        vi.mocked(signInAction).mockResolvedValue({ success: true });
        vi.mocked(getAnonWorkData).mockReturnValue({
          messages: [],
          fileSystemData: {},
        });
        vi.mocked(getProjects).mockResolvedValue([
          { id: "existing-1", name: "Old Project", createdAt: new Date(), updatedAt: new Date() },
        ]);
      });

      it("falls through to fetch existing projects", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(getProjects).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/existing-1");
      });
    });

    describe("on success — no anon work, existing projects", () => {
      beforeEach(() => {
        vi.mocked(signInAction).mockResolvedValue({ success: true });
        vi.mocked(getProjects).mockResolvedValue([
          { id: "most-recent", name: "Recent", createdAt: new Date(), updatedAt: new Date() },
          { id: "older", name: "Older", createdAt: new Date(), updatedAt: new Date() },
        ]);
      });

      it("redirects to the most recent project", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(mockPush).toHaveBeenCalledWith("/most-recent");
      });

      it("does not create a new project", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(createProject).not.toHaveBeenCalled();
      });
    });

    describe("on success — no anon work, no existing projects", () => {
      beforeEach(() => {
        vi.mocked(signInAction).mockResolvedValue({ success: true });
        vi.mocked(getProjects).mockResolvedValue([]);
        vi.mocked(createProject).mockResolvedValue(makeProject("brand-new"));
      });

      it("creates a new empty project", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(createProject).toHaveBeenCalledWith(
          expect.objectContaining({ messages: [], data: {} })
        );
      });

      it("redirects to the new project", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(mockPush).toHaveBeenCalledWith("/brand-new");
      });
    });

    describe("isLoading", () => {
      it("is true while the action is pending", async () => {
        let resolve!: (v: { success: boolean }) => void;
        vi.mocked(signInAction).mockReturnValue(
          new Promise((r) => { resolve = r; })
        );

        const { result } = renderHook(() => useAuth());

        act(() => {
          void result.current.signIn("user@example.com", "password123");
        });

        await waitFor(() => expect(result.current.isLoading).toBe(true));

        await act(async () => {
          resolve({ success: false });
        });
      });

      it("resets to false after successful signIn", async () => {
        vi.mocked(signInAction).mockResolvedValue({ success: true });
        vi.mocked(getProjects).mockResolvedValue([
          { id: "p1", name: "P", createdAt: new Date(), updatedAt: new Date() },
        ]);

        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signIn("user@example.com", "password123");
        });

        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe("signUp", () => {
    describe("on failure", () => {
      beforeEach(() => {
        vi.mocked(signUpAction).mockResolvedValue({
          success: false,
          error: "Email already registered",
        });
      });

      it("returns the error result", async () => {
        const { result } = renderHook(() => useAuth());
        let returnValue: Awaited<ReturnType<typeof result.current.signUp>>;

        await act(async () => {
          returnValue = await result.current.signUp(
            "taken@example.com",
            "password123"
          );
        });

        expect(returnValue!).toEqual({
          success: false,
          error: "Email already registered",
        });
      });

      it("does not redirect", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signUp("taken@example.com", "password123");
        });

        expect(mockPush).not.toHaveBeenCalled();
      });

      it("resets isLoading to false", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signUp("taken@example.com", "password123");
        });

        expect(result.current.isLoading).toBe(false);
      });
    });

    describe("on success", () => {
      beforeEach(() => {
        vi.mocked(signUpAction).mockResolvedValue({ success: true });
        vi.mocked(getProjects).mockResolvedValue([
          { id: "proj-1", name: "Project 1", createdAt: new Date(), updatedAt: new Date() },
        ]);
      });

      it("returns the success result", async () => {
        const { result } = renderHook(() => useAuth());
        let returnValue: Awaited<ReturnType<typeof result.current.signUp>>;

        await act(async () => {
          returnValue = await result.current.signUp(
            "new@example.com",
            "password123"
          );
        });

        expect(returnValue!).toEqual({ success: true });
      });

      it("runs post-sign-in logic and redirects", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signUp("new@example.com", "password123");
        });

        expect(mockPush).toHaveBeenCalledWith("/proj-1");
      });

      it("resets isLoading to false after completion", async () => {
        const { result } = renderHook(() => useAuth());

        await act(async () => {
          await result.current.signUp("new@example.com", "password123");
        });

        expect(result.current.isLoading).toBe(false);
      });
    });

    describe("isLoading", () => {
      it("is true while the action is pending", async () => {
        let resolve!: (v: { success: boolean }) => void;
        vi.mocked(signUpAction).mockReturnValue(
          new Promise((r) => { resolve = r; })
        );

        const { result } = renderHook(() => useAuth());

        act(() => {
          void result.current.signUp("new@example.com", "password123");
        });

        await waitFor(() => expect(result.current.isLoading).toBe(true));

        await act(async () => {
          resolve({ success: false });
        });
      });
    });
  });
});
