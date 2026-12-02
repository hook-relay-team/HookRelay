declare global {
  namespace Express {
    interface Request {
      /** Output of the validate() middleware (Express 5 makes req.query read-only). */
      validated: { body?: unknown; query?: unknown; params?: unknown };
      userId?: string;
      projectId?: string;
    }
  }
}

export {};
