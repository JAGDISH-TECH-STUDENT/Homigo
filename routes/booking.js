const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync.js");
const bookingController = require("../controllers/bookings.js");
const { isLoggedIn, validateObjectId } = require("../middleware.js");

router.post("/listings/:id/bookings", isLoggedIn, validateObjectId("id"), wrapAsync(bookingController.createBooking));

router.get("/bookings", isLoggedIn, wrapAsync(bookingController.getUserBookings));

router.get("/bookings/:bookingId", isLoggedIn, validateObjectId("bookingId"), wrapAsync(bookingController.getBookingDetails));

router.post("/bookings/:bookingId/cancel", isLoggedIn, validateObjectId("bookingId"), wrapAsync(bookingController.cancelBooking));

router.delete("/bookings/:bookingId", isLoggedIn, validateObjectId("bookingId"), wrapAsync(bookingController.deleteBooking));

router.get("/host/dashboard", isLoggedIn, wrapAsync(bookingController.getHostDashboard));

router.post("/host/bookings/:bookingId/confirm", isLoggedIn, validateObjectId("bookingId"), wrapAsync(bookingController.confirmBooking));

router.post("/host/bookings/:bookingId/reject", isLoggedIn, validateObjectId("bookingId"), wrapAsync(bookingController.rejectBooking));

module.exports = router;