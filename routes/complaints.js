const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const Complaint = require("../models/complaint");
const Notification = require("../models/notification");
const User = require("../models/user");
const Listing = require("../models/listing");
const Booking = require("../models/booking");
const { ensureAuth, ensureHost } = require("../middleware/auth");

const ALLOWED_CATEGORIES = ['booking', 'payment', 'listing', 'host', 'guest', 'other'];
const ALLOWED_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

router.post("/", ensureAuth, async (req, res) => {
  try {
    const { subject, description, category, priority, againstUser, listing, booking } = req.body;
    if (typeof subject !== "string" || subject.trim().length < 3 || subject.trim().length > 150) {
      return res.status(400).json({ error: "Subject must be between 3 and 150 characters" });
    }
    if (typeof description !== "string" || description.trim().length < 5 || description.trim().length > 2000) {
      return res.status(400).json({ error: "Description must be between 5 and 2000 characters" });
    }
    if (category && !ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: "Invalid complaint category" });
    }
    if (priority && !ALLOWED_PRIORITIES.includes(priority)) {
      return res.status(400).json({ error: "Invalid complaint priority" });
    }

    let validListing = null;
    if (listing) {
      if (!mongoose.isValidObjectId(listing)) {
        return res.status(400).json({ error: "Invalid listing ID" });
      }
      validListing = await Listing.findById(listing).select("_id owner");
      if (!validListing) {
        return res.status(404).json({ error: "Listing not found" });
      }
    }

    let validBooking = null;
    if (booking) {
      if (!mongoose.isValidObjectId(booking)) {
        return res.status(400).json({ error: "Invalid booking ID" });
      }
      validBooking = await Booking.findById(booking).populate("listing", "owner");
      if (!validBooking) {
        return res.status(404).json({ error: "Booking not found" });
      }
      const isBookingUser = validBooking.user.equals(req.user._id);
      const isListingOwner = validBooking.listing?.owner?.equals(req.user._id);
      if (!isBookingUser && !isListingOwner && req.user.role !== "admin") {
        return res.status(403).json({ error: "Not authorized to reference this booking" });
      }
    }

    let validAgainstUser = null;
    if (againstUser) {
      if (!mongoose.isValidObjectId(againstUser)) {
        return res.status(400).json({ error: "Invalid target user ID" });
      }
      if (againstUser.toString() === req.user._id.toString()) {
        return res.status(400).json({ error: "You cannot file a complaint against yourself" });
      }
      validAgainstUser = await User.findById(againstUser).select("_id");
      if (!validAgainstUser) {
        return res.status(404).json({ error: "Target user not found" });
      }
      // Require a real relationship (listing owner or booking counterparty) unless admin
      if (req.user.role !== "admin") {
        const matchesListingOwner = validListing?.owner?.equals(validAgainstUser._id);
        const matchesBookingParty = validBooking && (
          validBooking.user.equals(validAgainstUser._id) ||
          validBooking.listing?.owner?.equals(validAgainstUser._id)
        );
        if (!matchesListingOwner && !matchesBookingParty) {
          return res.status(403).json({ error: "Target user must be related to the referenced booking or listing" });
        }
      }
    }

    const complaint = new Complaint({
      subject: subject.trim(),
      description: description.trim(),
      category,
      priority,
      createdBy: req.user._id,
      againstUser: validAgainstUser?._id,
      listing: validListing?._id,
      booking: validBooking?._id
    });
    await complaint.save();

    if (validAgainstUser) {
      await Notification.create({
        user: validAgainstUser._id,
        type: 'complaint',
        title: `New Complaint: ${subject.trim()}`,
        message: `A complaint has been filed against you: ${description.trim().substring(0, 100)}...`,
        link: '/complaints'
      });
    }

    res.json({ success: true, complaint });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/", ensureAuth, async (req, res) => {
  try {
    const complaints = await Complaint.find({ createdBy: req.user._id })
      .sort({ createdAt: -1 });
    res.json({ complaints });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id", ensureAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid complaint ID" });
    }
    const complaint = await Complaint.findById(req.params.id)
      .populate("createdBy", "username email")
      .populate("againstUser", "username email")
      .populate("responses.respondedBy", "username email");
    if (!complaint) return res.status(404).json({ error: "Complaint not found" });
    const canView = complaint.createdBy._id.equals(req.user._id)
      || complaint.againstUser?._id.equals(req.user._id)
      || req.user.role === "admin";
    if (!canView) return res.status(403).json({ error: "Not authorized" });
    res.json({ complaint });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/respond", ensureAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid complaint ID" });
    }
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: "Complaint not found" });
    const canRespond = complaint.createdBy.equals(req.user._id)
      || complaint.againstUser?.equals(req.user._id)
      || req.user.role === "admin";
    if (!canRespond) return res.status(403).json({ error: "Not authorized" });
    if (typeof req.body.message !== "string" || req.body.message.trim().length < 1 || req.body.message.length > 2000) {
      return res.status(400).json({ error: "Message must be between 1 and 2000 characters" });
    }
    complaint.responses.push({
      message: req.body.message,
      respondedBy: req.user._id
    });
    await complaint.save();
    res.json({ success: true, complaint });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;