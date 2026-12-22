// For open sign-up apps. A household is named after the account that invited the others. Everyone keeps
// their own lists; those who have joined may look at, but not change, each other's.
import { element, button } from "../dom.js";
import { explain } from "./errors.js";

const MAX_MEMBERS = 20;

// "info" is { joined, invitations, members, people }; "people" are the others who can be looked at, as
// { id, email }. "viewer" is the app's way of showing one of them, given the person and a function that
// reads one of their lists. "reload" looks the household up again after a change.
export function householdPanel(backend, user, info, reload, viewer) {
  const message = element("p", { id: "household-message", role: "status" });
  const run = async (work) => {
    try {
      await work();
      await reload();
    } catch (error) {
      message.textContent = explain("That did not work.", error);
    }
  };
  const panel = element("section", { id: "household" }, element("h2", {}, "Household"));
  if (backend.demo) {
    panel.append(element("p", {}, "Sharing needs a Firebase project, so it is off in demo mode."));
    return panel;
  }

  const overview = element("div", { id: "household-overview" });
  const viewing = element("div", { id: "household-viewing", className: "stack", hidden: true });
  panel.append(overview, viewing);

  // One person's page takes the place of the list
  function view(person) {
    const back = button("Back to household", () => {
      viewing.hidden = true;
      viewing.replaceChildren();
      overview.hidden = false;
    });
    viewing.replaceChildren(back, viewer(person, (list) => backend.read(person.id, list)));
    overview.hidden = true;
    viewing.hidden = false;
    panel.scrollIntoView?.();
  }

  const viewButton = (person) => viewer && button("View", () => view(person), `View ${person.email}`);
  overview.append(element("p", {}, "Everyone in your household can see each other's workouts and history, and copy workouts. Only you can change yours."));

  if (info.joined) {
    overview.append(
      element("p", {}, `You are in ${info.joined.owner}'s household.`),
      element("ul", { className: "rows" }, ...info.people.map((person) =>
        element("li", {}, element("span", {}, person.email), viewButton(person) ?? ""))),
      button("Leave household", () => {
        if (confirm("Leave this household? You will no longer see each other's workouts and history.")) {
          run(() => backend.leave(user, info.joined.id));
        }
      }),
      message);
    return panel;
  }

  // Someone who has invited people keeps to their own household
  for (const invitation of info.members.length ? [] : info.invitations) {
    overview.append(element("p", {}, `${invitation.owner} invited you. `, button("Join", () => {
      if (confirm(`Join ${invitation.owner}'s household? Everyone in it will be able to see your workouts and history.`)) {
        run(() => backend.join(user, invitation.id));
      }
    }, `Join ${invitation.owner}'s household`)));
  }

  const email = element("input", { id: "household-email", type: "email", required: true });
  const form = element("form", { id: "household-invite", className: "stack" },
    element("label", {}, "Invite by email", email), element("button", { type: "submit" }, "Invite"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const invited = email.value.trim().toLowerCase();
    if (invited === user.email || info.members.includes(invited)) return (message.textContent = "That person is already in your household.");
    if (info.members.length >= MAX_MEMBERS) return (message.textContent = `A household can have up to ${MAX_MEMBERS} invited people.`);
    run(() => backend.setMembers(user, [...info.members, invited]));
  });

  overview.append(
    element("p", {}, "No email is sent to someone you invite: ask them to sign in with that address, open Account and choose Join."),
    element("ul", { className: "rows" }, ...info.members.map((member) => {
      const person = info.people.find((one) => one.email === member);
      return element("li", {},
        element("span", {}, member, person ? "" : element("span", { className: "hint" }, " (not joined yet)")),
        element("div", { className: "actions" }, (person && viewButton(person)) ?? "",
          button("Remove", () => run(() => backend.setMembers(user, info.members.filter((other) => other !== member))), `Remove ${member}`)));
    })),
    form, message);
  return panel;
}
