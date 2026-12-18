const jwt = require("jsonwebtoken");
const User = require("../models/User");

// ======================================================
// OPTIONAL AUTH
// Same token rules as `protect`, but guests are allowed.
// If a valid token exists -> req.user is set, otherwise the
// request continues as a guest (req.user = undefined).
// ======================================================

const optionalAuth = async (req, res, next) => {
  try {
    let token = null;

    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
      token = header.split(" ")[1];
    }

    if (!token && req.cookies?.token) token = req.cookies.token;

    if (!token) return next();

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId || decoded.id || decoded._id;

    if (!userId) return next();

    const user = await User.findById(userId).select("name role isBlocked");

    if (user && !user.isBlocked) {
      req.user = { userId: user._id, role: user.role, name: user.name };
    }
  } catch {
    // invalid / expired token -> treat as guest
  }

  next();
};

module.exports = optionalAuth;
