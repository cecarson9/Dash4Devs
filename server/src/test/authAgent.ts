import mongoose from "mongoose";
import request, { type Agent } from "supertest";
import { UserModel } from "../models/User.js";
import type { Provider } from "../auth/types.js";

type App = Parameters<typeof request.agent>[0];

/** Creates a user and a supertest agent whose session cookie is that user. */
export async function signInAs(
  app: App,
  options?: { displayName?: string; provider?: Provider; providerId?: string },
): Promise<{ agent: Agent; userId: string }> {
  const provider = options?.provider ?? "github";
  const user = await UserModel.create({
    displayName: options?.displayName ?? "Test User",
    identities: [
      {
        provider,
        providerId: options?.providerId ?? new mongoose.Types.ObjectId().toString(),
        username: "tester",
        email: "tester@example.com",
        linkedAt: new Date(),
      },
    ],
  });
  const agent = request.agent(app);
  const response = await agent.post("/api/test/session").send({ userId: user.id });
  if (response.status !== 204) {
    throw new Error(`Test login failed with ${response.status}: ${response.text}`);
  }
  return { agent, userId: user.id };
}
