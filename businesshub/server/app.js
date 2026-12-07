const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const mongoSanitize = require("express-mongo-sanitize");
const { apiLimiter } = require("./middleware/rateLimiter");
const discoverRoutes = require("./routes/discoverRoutes");
const followRoutes = require("./routes/followRoutes");
const myOrderRoutes = require("./routes/myOrderRoutes");
const savedProductRoutes = require("./routes/savedProductRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const verificationRoutes = require("./routes/verificationRoutes");
const assistantRoutes = require("./routes/assistantRoutes");
const helpRoutes = require("./routes/helpRoutes");
const planRoutes = require("./routes/planRoutes");
const { buildAllowedOrigins } = require("./config/cors");
const { errorHandler, notFound } = require("./middleware/errorHandler");

const authRoutes = require("./routes/authRoutes");
const businessRoutes = require("./routes/businessRoutes");
const productRoutes = require("./routes/productRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const customerRoutes = require("./routes/customerRoutes");
const orderRoutes = require("./routes/orderRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const receiptRoutes = require("./routes/receiptRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const aiRoutes = require("./routes/aiRoutes");
const subscriptionRoutes = require("./routes/subscriptionRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const adminRoutes = require("./routes/adminRoutes");
const notificationRoutes = require("./routes/notificationRoutes");

const app = express();

// Trust reverse proxy (Render) for accurate IP detection in rate limiting
app.set("trust proxy", 1);

// Security Headers
app.use(helmet());

// CORS: which origins may call the API (see config/cors.js)
const allowedOrigins = buildAllowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, Postman) or allowed origins
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("CORS policy violation: Origin not allowed"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Body and Cookie Parsing
// The Paystack webhook signature is computed over the exact raw bytes, so keep
// them for that one route only.
app.use(
  express.json({
    limit: "10mb",
    verify: (req, res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith("/api/subscriptions/webhook")) req.rawBody = buf;
    },
  }),
);
app.use(cookieParser());

// Data Sanitization
app.use(mongoSanitize());

// Logging
if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}

// Rate Limiting
app.use("/api", apiLimiter);

// Health Check Route
app.get("/api/health", (req, res) =>
  res.json({ success: true, message: "BusinessHub API is running." }),
);

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/businesses", businessRoutes);
app.use("/api/discover", discoverRoutes);
app.use("/api/follows", followRoutes);
app.use("/api/my-orders", myOrderRoutes);
app.use("/api/saved-products", savedProductRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/assistant", assistantRoutes);
app.use("/api/help", helpRoutes);
app.use("/api/plans", planRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/receipts", receiptRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);

// Error Handling Middlewares
app.use(notFound);
app.use(errorHandler);

module.exports = app;
