const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const Razorpay = require("razorpay");

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

module.exports.createBooking = async (req, res) => {
    try {
        const listing = await Listing.findById(req.params.id);
        if (!listing) {
            return res.status(404).json({ error: "Listing not found" });
        }
        if (listing.active === false) {
            return res.status(400).json({ error: "This listing is not available" });
        }
        if (listing.owner.equals(req.user._id)) {
            return res.status(400).json({ error: "You cannot book your own listing" });
        }
        if (req.user.role === 'host') {
            return res.status(400).json({ error: "Hosts cannot book listings" });
        }

        const { checkIn, checkOut, guests } = req.body.booking || {};
        const checkInDate = new Date(checkIn);
        const checkOutDate = new Date(checkOut);

        if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
            return res.status(400).json({ error: "Invalid date format" });
        }

        const nights = Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24));
        if (nights < 1 || checkInDate < new Date(new Date().setHours(0, 0, 0, 0))) {
            return res.status(400).json({ error: "Check-out must be after check-in" });
        }
        if (nights > 90) {
            return res.status(400).json({ error: "Maximum stay duration is 90 nights" });
        }

        const guestCount = Number(guests);
        if (!Number.isInteger(guestCount) || guestCount < 1 || (listing.maxGuests && guestCount > listing.maxGuests)) {
            return res.status(400).json({ error: `Guests must be between 1 and ${listing.maxGuests || 20}` });
        }

        const lockUntil = new Date(Date.now() + 30 * 1000);
        const lockedListing = await Listing.findOneAndUpdate(
            {
                _id: listing._id,
                active: { $ne: false },
                $or: [
                    { bookingLockUntil: null },
                    { bookingLockUntil: { $lt: new Date() } }
                ]
            },
            { $set: { bookingLockUntil: lockUntil } },
            { new: true }
        );
        if (!lockedListing) {
            return res.status(409).json({ error: "This listing is busy. Please try again in a moment." });
        }

        try {
            const overlapping = await Booking.findOne({
                listing: listing._id,
                $or: [{ checkIn: { $lt: checkOutDate }, checkOut: { $gt: checkInDate } }],
                $and: [{
                    $or: [
                        { status: "confirmed" },
                        { status: "pending", createdAt: { $gte: new Date(Date.now() - 15 * 60 * 1000) } }
                    ]
                }]
            });
            if (overlapping) {
                return res.status(400).json({ error: "These dates are already booked or being reserved" });
            }

            const subtotal = listing.price * nights;
            const serviceFee = Math.round(subtotal * 0.12);
            const totalPrice = subtotal + serviceFee;

            const booking = new Booking({
                user: req.user._id,
                listing: listing._id,
                checkIn: checkInDate,
                checkOut: checkOutDate,
                guests: guestCount,
                totalPrice,
                status: "pending"
            });
            await booking.save();
            res.status(201).json({ success: true, booking });
        } finally {
            await Listing.updateOne({ _id: listing._id, bookingLockUntil: lockUntil }, { $set: { bookingLockUntil: null } });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

module.exports.getUserBookings = async (req, res) => {
    if (req.user.role === 'host') {
        return res.status(403).json({ error: "Host accounts cannot access bookings", bookings: [] });
    }
    const bookings = await Booking.find({ user: req.user._id })
        .populate("listing")
        .sort({ createdAt: -1 });
    res.json({ bookings });
};

module.exports.getBookingDetails = async (req, res) => {
    if (req.user.role === 'host') {
        return res.status(403).json({ error: "Host accounts cannot access bookings" });
    }
    const booking = await Booking.findById(req.params.bookingId)
        .populate("listing")
        .populate("user", "username email");
    if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
    }
    if (!booking.user._id.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    res.json({ booking });
};

module.exports.cancelBooking = async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId);
    if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
    }
    if (!booking.user.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    if (booking.status !== "confirmed") {
        return res.status(400).json({ error: "Only confirmed bookings can be cancelled" });
    }
    if (booking.checkIn <= new Date()) {
        return res.status(400).json({ error: "Bookings cannot be cancelled on or after check-in date" });
    }
    if (booking.paymentId && booking.paymentStatus === "paid") {
        try {
            const refund = await razorpay.payments.refund(booking.paymentId, {
                amount: Math.round(booking.totalPrice * 100),
                notes: { bookingId: booking._id.toString() }
            });
            booking.refundId = refund.id;
            booking.paymentStatus = "refunded";
        } catch (error) {
            console.error("Razorpay refund error:", error);
            return res.status(502).json({ error: "Unable to process the payment refund. Booking was not cancelled." });
        }
    }
    booking.status = "cancelled";
    await booking.save();
    res.json({ success: true, booking });
};

module.exports.deleteBooking = async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId);
    if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
    }
    if (!booking.user.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    if (booking.status !== "pending") {
        return res.status(400).json({ error: "Only pending bookings can be deleted" });
    }
    if (booking.paymentStatus === "created" || booking.paymentStatus === "paid") {
        return res.status(409).json({ error: "Cannot delete a booking with an active or completed payment" });
    }
    await Booking.findByIdAndDelete(req.params.bookingId);
    res.json({ success: true, message: "Booking deleted" });
};

module.exports.getListingBookings = async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
    }
    if (!listing.owner.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    const bookings = await Booking.find({ listing: req.params.id })
        .populate("user", "username email")
        .sort({ createdAt: -1 });
    res.json({ bookings, listing });
};

module.exports.getHostDashboard = async (req, res) => {
    if (req.user.role !== 'host') {
        return res.status(403).json({ error: "Only hosts can access the dashboard" });
    }
    const listings = await Listing.find({ owner: req.user._id });
    const listingIds = listings.map(l => l._id);
    const bookings = await Booking.find({ listing: { $in: listingIds } })
        .populate("listing")
        .populate("user", "username email")
        .sort({ createdAt: -1 });
    const pendingBookings = bookings.filter(b => b.status === 'pending').length;
    const confirmedBookings = bookings.filter(b => b.status === 'confirmed').length;
    res.json({ bookings, listings, stats: { pending: pendingBookings, confirmed: confirmedBookings } });
};

module.exports.confirmBooking = async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId).populate('listing');
    if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
    }
    if (!booking.listing.owner.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    if (booking.status !== 'pending') {
        return res.status(400).json({ error: "Only pending bookings can be confirmed" });
    }
    if (booking.paymentStatus !== 'paid') {
        return res.status(400).json({ error: "Only paid bookings can be confirmed" });
    }

    const lockUntil = new Date(Date.now() + 30 * 1000);
    const lockedListing = await Listing.findOneAndUpdate(
        {
            _id: booking.listing._id,
            $or: [
                { bookingLockUntil: null },
                { bookingLockUntil: { $lt: new Date() } }
            ]
        },
        { $set: { bookingLockUntil: lockUntil } },
        { new: true }
    );
    if (!lockedListing) {
        return res.status(409).json({ error: "This listing is busy. Please try again in a moment." });
    }

    try {
        const overlapping = await Booking.exists({
            _id: { $ne: booking._id },
            listing: booking.listing._id,
            status: "confirmed",
            checkIn: { $lt: booking.checkOut },
            checkOut: { $gt: booking.checkIn }
        });
        if (overlapping) {
            return res.status(409).json({ error: "These dates are already confirmed for another booking" });
        }

        booking.status = 'confirmed';
        await booking.save();
        res.json({ success: true, booking });
    } finally {
        await Listing.updateOne(
            { _id: booking.listing._id, bookingLockUntil: lockUntil },
            { $set: { bookingLockUntil: null } }
        );
    }
};

module.exports.rejectBooking = async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId).populate('listing');
    if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
    }
    if (!booking.listing.owner.equals(req.user._id)) {
        return res.status(403).json({ error: "Not authorized" });
    }
    if (booking.status !== 'pending') {
        return res.status(400).json({ error: "Only pending bookings can be rejected" });
    }
    booking.status = 'rejected';
    await booking.save();
    res.json({ success: true, booking });
};
