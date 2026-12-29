const User = require("../models/user");
const Booking = require("../models/booking");

module.exports.signUp = async (req, res, next) => {
    try {
        const { username, email, password } = req.body;
        if (typeof password !== "string" || password.length < 8) {
            return res.status(400).json({ error: "Password must be at least 8 characters long" });
        }
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
        if (!normalizedEmail) {
            return res.status(400).json({ error: "Email address is required" });
        }
        const existingEmail = await User.exists({ email: normalizedEmail });
        if (existingEmail) {
            return res.status(400).json({ error: "An account with this email already exists" });
        }
        const newUser = new User({ email: normalizedEmail, username, role: 'guest' });
        const registeredUser = await User.register(newUser, password);
        req.login(registeredUser, (err) => {
            if (err) return next(err);
            res.status(201).json({
                success: true,
                user: { _id: registeredUser._id, username: registeredUser.username, email: registeredUser.email, role: registeredUser.role }
            });
        });
    } catch (e) {
        if (e.code === 11000 && e.keyPattern?.email) {
            return res.status(400).json({ error: "An account with this email already exists" });
        }
        res.status(400).json({ error: e.message });
    }
};

module.exports.login = async (req, res, next) => {
    if (req.user.blocked) {
        req.logout((err) => {
            if (err) return next(err);
            return res.status(403).json({ error: "Your account has been blocked. Contact admin for support." });
        });
        return;
    }
    res.json({
        success: true,
        user: { _id: req.user._id, username: req.user.username, email: req.user.email, role: req.user.role, blocked: req.user.blocked }
    });
};

module.exports.logout = (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        res.json({ success: true, message: "Logged out" });
    });
};

module.exports.getMe = (req, res) => {
    if (req.user) {
        res.json({ user: { _id: req.user._id, username: req.user.username, email: req.user.email, role: req.user.role, blocked: req.user.blocked } });
    } else {
        res.json({ user: null });
    }
};

module.exports.upgradeToHost = async (req, res, next) => {
    try {
        if (req.user.role !== 'guest') {
            return res.status(400).json({ error: "Only guest accounts can upgrade to host" });
        }
        const activePaymentBooking = await Booking.exists({
            user: req.user._id,
            status: 'pending',
            paymentStatus: { $in: ['created', 'paid'] }
        });
        if (activePaymentBooking) {
            return res.status(409).json({
                error: "You have a pending booking with an active payment. Please wait for it to complete or expire before upgrading to host."
            });
        }
        req.user.role = 'host';
        await req.user.save();
        // Cancel any unpaid pending guest bookings once upgraded to host
        await Booking.updateMany(
            { user: req.user._id, status: 'pending', paymentStatus: { $in: ['unpaid', 'failed'] } },
            { status: 'cancelled' }
        );
        res.json({ success: true, user: { _id: req.user._id, username: req.user.username, email: req.user.email, role: req.user.role } });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};
