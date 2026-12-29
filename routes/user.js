const express = require("express");
const router = express.Router();
const passport = require("passport");
const userController = require("../controllers/user.js");
const { isLoggedIn } = require("../middleware.js");

router.post("/signup", userController.signUp);
router.post("/login", (req, res, next) => {
    passport.authenticate("local", (err, user, info) => {
        if (err) return next(err);
        if (!user) {
            return res.status(401).json({ error: info?.message || "Invalid username or password" });
        }
        if (user.blocked) {
            return res.status(403).json({ error: "Your account has been blocked. Contact admin for support." });
        }
        req.session.regenerate((regenErr) => {
            if (regenErr) return next(regenErr);
            req.logIn(user, (loginErr) => {
                if (loginErr) return next(loginErr);
                return userController.login(req, res, next);
            });
        });
    })(req, res, next);
});
router.get("/logout", userController.logout);
router.get("/me", userController.getMe);
router.post("/upgrade-to-host", isLoggedIn, userController.upgradeToHost);

module.exports = router;
