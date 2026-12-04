import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Container } from "@core/di/container";
import { AppError } from "@core/errors/app-error";
import { renderWithContainer } from "../../../../test-utils/render-with-container";
import type { AuthRepository } from "../../domain/auth-repository";
import { authRepositoryToken } from "../dependencies";
import { sessionStore } from "../session-store";
import { SignInScreen } from "../sign-in-screen";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const session = { token: "t", expiresAt: new Date("2030-01-01T00:00:00Z"), user: { id: "u1", name: "Sam" } };

async function setup(signIn: AuthRepository["signIn"]) {
  const repository: AuthRepository = { signIn: jest.fn(signIn), restore: jest.fn(), signOut: jest.fn() };
  await renderWithContainer(<SignInScreen />, new Container().bind(authRepositoryToken, repository));
  return repository;
}

describe("SignInScreen", () => {
  beforeEach(() => sessionStore.getState().signedOut());

  it("validates the name before calling the server", async () => {
    const repository = await setup(async () => session);
    await fireEvent.press(screen.getByRole("button", { name: "Start talking" }));
    expect(screen.getByText("Enter a name so others know who's talking.")).toBeTruthy();
    expect(repository.signIn).not.toHaveBeenCalled();
  });

  it("signs in with the trimmed name and stores the session", async () => {
    const repository = await setup(async () => session);
    await fireEvent.changeText(screen.getByLabelText("Your name"), "  Sam  ");
    await fireEvent.press(screen.getByRole("button", { name: "Start talking" }));

    await waitFor(() => expect(sessionStore.getState().state.status).toBe("signedIn"));
    expect(repository.signIn).toHaveBeenCalledWith("Sam");
  });

  it("shows a friendly error when the server can't be reached", async () => {
    await setup(async () => {
      throw new AppError("network", "fetch failed");
    });
    await fireEvent.changeText(screen.getByLabelText("Your name"), "Sam");
    await fireEvent.press(screen.getByRole("button", { name: "Start talking" }));

    expect(await screen.findByText("Can't reach the server. Check your connection.")).toBeTruthy();
    expect(sessionStore.getState().state.status).toBe("signedOut");
  });
});
