// Anyone can create an account. Data is private to it, though a household can look at each other's.
import { verifyPanel } from "./auth.js";
import { householdPanel } from "./household.js";

export const access = {
  signUp: true,
  async gate(backend, user, { enter }) {
    if (!user.emailVerified) return { screen: verifyPanel(backend, user.email, enter) };
    const household = await backend.getHousehold(user);
    return {
      space: user.uid,
      admin: true,
      extend: ({ account, frame, person, reload }) => account.append(householdPanel(backend, person, household, reload, frame.viewer()))
    };
  }
};
