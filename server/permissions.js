/**
 * What each role may do — now on the server, where it is a rule rather than a
 * suggestion.
 *
 * The browser keeps its own copy of this table to decide what to *show*. This
 * one decides what actually happens, and it is the only one that counts: a user
 * editing their session in devtools changes what their menu looks like and
 * nothing else, because the token they present is checked here against a row
 * this process owns.
 */

export const PERMISSIONS = {
  admin: ['structure', 'roomStatus', 'rent', 'users', 'data'],
  manager: ['structure', 'roomStatus', 'rent'],
  staff: ['roomStatus', 'rent'],
  viewer: [],
}

export const may = (role, permission) => (PERMISSIONS[role] ?? []).includes(permission)

/** An error carrying the status code the response should use. */
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    Object.assign(this, extra)
  }
}

export const unauthorized = (message = 'Sign in to continue.') => new HttpError(401, message)
export const forbidden = (message = 'Your account is not allowed to do that.') =>
  new HttpError(403, message)
export const notFound = (message = 'That no longer exists.') => new HttpError(404, message)
export const badRequest = (message) => new HttpError(400, message)
export const conflict = (message, extra) => new HttpError(409, message, extra)

/** Express middleware: refuses anybody without `permission`. */
export const require_ = (permission) => (req, _res, next) => {
  if (!req.user) return next(unauthorized())
  if (!may(req.user.role, permission)) return next(forbidden())
  return next()
}
