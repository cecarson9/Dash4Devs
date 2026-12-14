import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";

function validationDetails(error: mongoose.Error.ValidationError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const [field, fieldError] of Object.entries(error.errors)) {
    details[field] = fieldError.message;
  }
  return details;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({ error: "Validation failed", details: validationDetails(err) });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    const message = err.path === "_id" ? "Invalid id" : "Invalid value";
    res.status(400).json({ error: message });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};
