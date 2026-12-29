const mongoose = require("mongoose");
const User = require("../models/user");

if(process.env.NODE_ENV != "production"){
    require("dotenv").config();
}

const dbUrl = process.env.ATLASDB_URL;

async function seedAdmin() {
    try {
        const adminUsername = (process.env.ADMIN_USERNAME || "").trim();
        const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
        const adminPassword = process.env.ADMIN_PASSWORD || "";

        if (!adminUsername || !adminEmail || adminPassword.length < 8) {
            console.error("Set ADMIN_USERNAME, ADMIN_EMAIL, and ADMIN_PASSWORD (min 8 chars) in environment variables.");
            process.exit(1);
        }

        await mongoose.connect(dbUrl);
        console.log("Connected to database");

        const existingAdmin = await User.findOne({ role: "admin" });
        if (existingAdmin) {
            console.log("Admin user already exists:");
            console.log(`Username: ${existingAdmin.username}`);
            console.log(`Email: ${existingAdmin.email}`);
            console.log(`Role: ${existingAdmin.role}`);
            process.exit(0);
        }

        const existingUser = await User.findOne({
            $or: [{ username: adminUsername }, { email: adminEmail }]
        });

        if (existingUser) {
            console.error("A non-admin account already exists with this username or email. Refusing to auto-promote.");
            process.exit(1);
        }

        const adminUser = new User({
            username: adminUsername,
            email: adminEmail,
            role: "admin"
        });

        await User.register(adminUser, adminPassword);

        console.log("Admin user created successfully!");
        console.log(`Username: ${adminUsername}`);
        console.log(`Email: ${adminEmail}`);

        process.exit(0);
    } catch (error) {
        console.error("Error seeding admin:", error);
        process.exit(1);
    }
}

seedAdmin();
