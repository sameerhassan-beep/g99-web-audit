// httpOnly cookie holding CRO's own signed session (see session.ts). Kept in its own file (no
// next/headers or database imports) so both the middleware (edge-safe) and route handlers can
// import the name without pulling Node-only code into the edge bundle.
export const CRO_SESSION_COOKIE = 'cro_session';
