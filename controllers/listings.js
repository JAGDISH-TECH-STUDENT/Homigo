const Listing = require("../models/listing");
const axios = require('axios');
const { clearCache } = require("../utils/cache.js");

const TOMTOM_API_KEY = process.env.TOMTOM_API_KEY;

module.exports.index = async (req, res) => {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const listingsProjection = {
        title: 1,
        description: 1,
        price: 1,
        location: 1,
        country: 1,
        category: 1,
        images: 1,
        active: 1,
        bedrooms: 1,
        beds: 1,
        baths: 1,
        maxGuests: 1,
        owner: 1,
        createdAt: 1
    };

    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const total = await Listing.countDocuments({ active: { $ne: false } });
    const allListings = await Listing.find({ active: { $ne: false } })
        .select(listingsProjection)
        .populate("owner", "username")
        .skip(skip)
        .limit(safeLimit)
        .lean();

    let userFavorites = [];
    if (req.user) {
        const Favorite = require("../models/favorite");
        const favorites = await Favorite.find({ user: req.user._id });
        userFavorites = favorites.map(fav => fav.listing.toString());
    }
    res.json({ 
        listings: allListings, 
        userFavorites,
        pagination: {
            page,
            limit: safeLimit,
            total,
            pages: Math.ceil(total / safeLimit)
        }
    });
};

module.exports.showListing = async (req, res) => {
    const { id } = req.params;
    const listing = await Listing.findOne({ _id: id, active: { $ne: false } })
        .populate({ path: "reviews", populate: { path: "author", select: "username" } })
        .populate("owner", "username")
        .select('-__v')
        .lean();
    if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
    }
    const storedCoordinates = listing.geometry?.coordinates;
    let coords = storedCoordinates?.length === 2
        ? { lat: storedCoordinates[1], lon: storedCoordinates[0] }
        : { lat: 28.6139, lon: 77.2090 };
    if ((!storedCoordinates || storedCoordinates.length !== 2) && process.env.TOMTOM_API_KEY) {
        try {
            const geoRes = await axios.get(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(listing.location)}.json?key=${process.env.TOMTOM_API_KEY}`);
            if (geoRes.data.results && geoRes.data.results[0]?.position) {
                coords = geoRes.data.results[0].position;
            }
        } catch (e) {
            // use default coords
        }
    }
    res.json({ listing, coords });
};

module.exports.createListing = async (req, res) => {
    try {
        let lat = 28.6139, lon = 77.2090;
        if (process.env.TOMTOM_API_KEY) {
            try {
                const geoRes = await axios.get(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(req.body.listing.location)}.json?key=${process.env.TOMTOM_API_KEY}`);
                if (geoRes.data.results && geoRes.data.results[0]?.position) {
                    lat = geoRes.data.results[0].position.lat;
                    lon = geoRes.data.results[0].position.lon;
                }
            } catch (e) {
                // use default coords
            }
        }

        if (req.body.listing.category === '') {
            delete req.body.listing.category;
        }

        const newListing = new Listing(req.body.listing);
        newListing.owner = req.user._id;

        if (req.files && req.files.length > 0) {
            newListing.images = req.files.map(file => ({
                url: file.path,
                filename: file.filename
            }));
        } else {
            newListing.images = [{
                url: "https://thumbs.dreamstime.com/z/no-photo-available-missing-image-no-image-symbol-isolated-white-background-no-photo-available-missing-image-no-image-272386839.jpg",
                filename: "no-image"
            }];
        }

        newListing.geometry = { type: 'Point', coordinates: [lon, lat] };
        const savedListing = await newListing.save();
        clearCache();
        res.status(201).json({ success: true, listing: savedListing });
    } catch (err) {
        console.error("Create listing error:", err);
        if (err.message && err.message.includes("Cannot read")) {
            res.status(500).json({ error: "Image upload failed. Please try a different image format (JPG, PNG, or WebP)." });
        } else {
            res.status(500).json({ error: err.message });
        }
    }
};

module.exports.updateListing = async (req, res) => {
    const { id } = req.params;
    const payload = req.body.listing || req.body;

    const listingData = {
      title: payload.title,
      description: payload.description,
      location: payload.location,
      country: payload.country,
      price: payload.price,
      category: payload.category,
      bedrooms: payload.bedrooms,
      beds: payload.beds,
      baths: payload.baths,
      maxGuests: payload.maxGuests,
      amenities: payload.amenities,
      houseRules: payload.houseRules,
      checkInTime: payload.checkInTime,
      checkOutTime: payload.checkOutTime,
    };

    let existingImages = [];
    if (req.body.existingImages) {
      existingImages = Array.isArray(req.body.existingImages)
        ? req.body.existingImages
        : [req.body.existingImages];
    }

    if (listingData.category === '') {
        delete listingData.category;
    }

    const listing = await Listing.findById(id);
    if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
    }

    const locationChanged = listingData.location && listingData.location !== listing.location;

    if (listingData.title !== undefined) listing.title = listingData.title;
    if (listingData.description !== undefined) listing.description = listingData.description;
    if (listingData.location !== undefined) listing.location = listingData.location;
    if (listingData.country !== undefined) listing.country = listingData.country;
    if (listingData.price !== undefined) listing.price = Number(listingData.price);
    if (listingData.category !== undefined) listing.category = listingData.category;
    if (listingData.bedrooms !== undefined) listing.bedrooms = Number(listingData.bedrooms);
    if (listingData.beds !== undefined) listing.beds = Number(listingData.beds);
    if (listingData.baths !== undefined) listing.baths = Number(listingData.baths);
    if (listingData.maxGuests !== undefined) listing.maxGuests = Number(listingData.maxGuests);
    if (listingData.amenities !== undefined) {
        listing.amenities = Array.isArray(listingData.amenities)
            ? listingData.amenities
            : [listingData.amenities];
    }
    if (listingData.houseRules !== undefined) listing.houseRules = listingData.houseRules;
    if (listingData.checkInTime !== undefined) listing.checkInTime = listingData.checkInTime;
    if (listingData.checkOutTime !== undefined) listing.checkOutTime = listingData.checkOutTime;

    if (locationChanged && process.env.TOMTOM_API_KEY) {
        try {
            const geoRes = await axios.get(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(listing.location)}.json?key=${process.env.TOMTOM_API_KEY}`);
            if (geoRes.data.results && geoRes.data.results[0]?.position) {
                const { lat, lon } = geoRes.data.results[0].position;
                listing.geometry = { type: 'Point', coordinates: [lon, lat] };
            }
        } catch (e) {
            // keep existing coordinates if geocoding fails
        }
    }

    // Only keep existing image URLs that already belong to this listing (prevents URL injection)
    const allowedExistingUrls = new Set((listing.images || []).map(img => img.url));
    const existingByUrl = new Map((listing.images || []).map(img => [img.url, img]));
    let finalImages = [];

    if (existingImages.length > 0) {
        finalImages = existingImages
            .filter(url => typeof url === 'string' && allowedExistingUrls.has(url))
            .map(url => existingByUrl.get(url));
    }

    if (req.files && req.files.length > 0) {
        const newImages = req.files.map(file => ({
            url: file.path,
            filename: file.filename
        }));
        finalImages = [...finalImages, ...newImages];
    }

    if (finalImages.length === 0 && listing.images && listing.images.length > 0) {
        finalImages = listing.images;
    }

    if (finalImages.length === 0) {
        finalImages = [{
            url: "https://thumbs.dreamstime.com/z/no-photo-available-missing-image-no-image-symbol-isolated-white-background-no-photo-available-missing-image-no-image-272386839.jpg",
            filename: "no-image"
        }];
    }

    listing.images = finalImages;
    await listing.save();
    clearCache();
    res.json({ success: true, listing });
};

module.exports.deleteListing = async (req, res) => {
    const { id } = req.params;
    const Booking = require("../models/booking");
    const activeBooking = await Booking.exists({
        listing: id,
        status: "confirmed",
        checkOut: { $gt: new Date() }
    });
    if (activeBooking) {
        return res.status(409).json({
            error: "Cannot delete a listing with active confirmed bookings. Please resolve or cancel them first."
        });
    }
    const listing = await Listing.findByIdAndDelete(id);
    if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
    }
    clearCache();
    res.json({ success: true, message: "Listing deleted" });
};

module.exports.getHostListings = async (req, res) => {
    if (req.user.role !== 'host') {
        return res.status(403).json({ error: "Only hosts can access their listings" });
    }
    const listings = await Listing.find({ owner: req.user._id });
    res.json({ listings });
};

module.exports.searchListings = async (req, res) => {
    const { q, category, minPrice, maxPrice, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit) || 20, 1), 50);
    const skip = (pageNum - 1) * limitNum;
    
    let query = { active: { $ne: false } };

    if (q && q.trim() !== "") {
        const searchQuery = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const searchRegex = new RegExp(searchQuery, 'i');
        query.$or = [
            { title: searchRegex },
            { location: searchRegex },
            { country: searchRegex },
            { description: searchRegex }
        ];
    }

    if (category && category.trim() !== "") {
        query.category = category.trim();
    }

    if (minPrice || maxPrice) {
        query.price = {};
        if (minPrice && !isNaN(minPrice)) query.price.$gte = parseInt(minPrice);
        if (maxPrice && !isNaN(maxPrice)) query.price.$lte = parseInt(maxPrice);
    }

    const listingsProjection = {
        title: 1,
        description: 1,
        price: 1,
        location: 1,
        country: 1,
        category: 1,
        images: 1,
        active: 1,
        bedrooms: 1,
        beds: 1,
        baths: 1,
        maxGuests: 1,
        owner: 1,
        createdAt: 1
    };

    const total = await Listing.countDocuments(query);
    const allListings = await Listing.find(query)
        .select(listingsProjection)
        .populate("owner", "username")
        .skip(skip)
        .limit(limitNum)
        .lean();

    let userFavorites = [];
    if (req.user) {
        const Favorite = require("../models/favorite");
        const favorites = await Favorite.find({ user: req.user._id });
        userFavorites = favorites.map(fav => fav.listing.toString());
    }

    res.json({
        listings: allListings,
        userFavorites,
        pagination: {
            page: pageNum,
            limit: limitNum,
            total,
            pages: Math.ceil(total / limitNum)
        },
        filters: { q: q || "", category: category || "", minPrice: minPrice || "", maxPrice: maxPrice || "" }
    });
};
