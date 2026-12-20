import { Schema, model, type Types } from "mongoose";
import { PROVIDERS, type Provider } from "../auth/types.js";

export interface UserIdentity {
  provider: Provider;
  providerId: string;
  email?: string;
  emailVerified?: boolean;
  username?: string;
  linkedAt: Date;
}

export interface UserAttrs {
  displayName: string;
  avatarUrl?: string;
  identities: UserIdentity[];
}

const identitySchema = new Schema(
  {
    provider: { type: String, required: true, enum: PROVIDERS },
    providerId: { type: String, required: true },
    email: { type: String },
    emailVerified: { type: Boolean },
    username: { type: String },
    linkedAt: { type: Date, required: true },
  },
  { _id: false },
);

const userSchema = new Schema<UserAttrs>(
  {
    displayName: { type: String, required: true, trim: true, maxlength: 200 },
    avatarUrl: { type: String },
    identities: {
      type: [identitySchema],
      required: true,
      validate: {
        validator: (value: unknown) => Array.isArray(value) && value.length > 0,
        message: "A user must have at least one identity.",
      },
    },
  },
  { timestamps: true, collection: "users" },
);

// One provider account maps to exactly one user. Both fields belong to the same
// identities element, so this is one multikey index entry per identity.
userSchema.index({ "identities.provider": 1, "identities.providerId": 1 }, { unique: true });

export const UserModel = model<UserAttrs>("User", userSchema);

export type UserDocument = InstanceType<typeof UserModel> & { _id: Types.ObjectId };
