import { Schema, model } from "mongoose";
import { PROVIDERS } from "../auth/types.js";

const connectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, required: true, enum: PROVIDERS },
    accessToken: { type: String, required: true, select: false },
    refreshToken: { type: String, select: false },
    expiresAt: { type: Date },
    scopes: { type: [String], required: true, default: [] },
    keyVersion: { type: Number, required: true },
  },
  { timestamps: true, collection: "connections" },
);

connectionSchema.index({ userId: 1, provider: 1 }, { unique: true });

export const ConnectionModel = model("Connection", connectionSchema);
