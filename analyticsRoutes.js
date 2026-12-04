import { verifyOwner } from "./verifyRoles.js";

export const addAnalyticsRoutes = async (
    app,
    db,
    verifyToken
) => {
    const equipmentCollection = db.collection("equipment");
    const bookingsCollection = db.collection("bookings");
    const paymentsCollection = db.collection("payments");

    await equipmentCollection.createIndex({
        ownerId: 1,
        status: 1,
    });

    await paymentsCollection.createIndex({
        ownerId: 1,
        paidAt: -1,
    });

    app.get(
        "/api/owner/analytics",
        verifyToken,
        verifyOwner,
        async (req, res) => {
            try {
                const ownerId = req.user.id;
                const now = new Date();

                // Include the current UTC month and five previous months.
                const startMonth = new Date(
                    Date.UTC(
                        now.getUTCFullYear(),
                        now.getUTCMonth() - 5,
                        1
                    )
                );

                const nextMonth = new Date(
                    Date.UTC(
                        now.getUTCFullYear(),
                        now.getUTCMonth() + 1,
                        1
                    )
                );

                const paidPaymentsFilter = {
                    ownerId,
                    paymentStatus: "paid",
                    currency: "usd",
                };

                const [
                    equipmentGroups,
                    totalPaidBookings,
                    activeRentals,
                    paymentTotals,
                    monthlyTotals,
                ] = await Promise.all([
                    equipmentCollection
                        .aggregate([
                            {
                                $match: {
                                    ownerId,
                                },
                            },
                            {
                                $group: {
                                    _id: "$status",
                                    count: { $sum: 1 },
                                },
                            },
                        ])
                        .toArray(),

                    bookingsCollection.countDocuments({
                        ownerId,
                        paymentStatus: "paid",
                    }),

                    bookingsCollection.countDocuments({
                        ownerId,
                        paymentStatus: "paid",
                        bookingStatus: "active",
                    }),

                    paymentsCollection
                        .aggregate([
                            {
                                $match: paidPaymentsFilter,
                            },
                            {
                                $group: {
                                    _id: null,
                                    totalCents: {
                                        $sum: "$totalCents",
                                    },
                                },
                            },
                        ])
                        .toArray(),

                    paymentsCollection
                        .aggregate([
                            {
                                $match: {
                                    ...paidPaymentsFilter,
                                    paidAt: {
                                        $gte: startMonth,
                                        $lt: nextMonth,
                                    },
                                },
                            },
                            {
                                $group: {
                                    _id: {
                                        $dateToString: {
                                            format: "%Y-%m",
                                            date: "$paidAt",
                                            timezone: "UTC",
                                        },
                                    },

                                    totalCents: {
                                        $sum: "$totalCents",
                                    },

                                    paidBookings: {
                                        $sum: 1,
                                    },
                                },
                            },
                            {
                                $sort: {
                                    _id: 1,
                                },
                            },
                        ])
                        .toArray(),
                ]);

                const getStatusCount = (status) => {
                    const group = equipmentGroups.find(
                        (item) => item._id === status
                    );

                    return group?.count || 0;
                };

                const totalListings = equipmentGroups.reduce(
                    (total, item) => total + item.count,
                    0
                );

                const approvedListings =
                    getStatusCount("approved");

                const pendingListings =
                    getStatusCount("pending");

                const rejectedListings =
                    getStatusCount("rejected");

                const monthlyPayments = [];

                // Include zero totals for months without payments.
                for (let index = 0; index < 6; index += 1) {
                    const monthDate = new Date(
                        Date.UTC(
                            startMonth.getUTCFullYear(),
                            startMonth.getUTCMonth() + index,
                            1
                        )
                    );

                    const month = monthDate
                        .toISOString()
                        .slice(0, 7);

                    const payment = monthlyTotals.find(
                        (item) => item._id === month
                    );

                    monthlyPayments.push({
                        month,

                        label: monthDate.toLocaleDateString(
                            "en-US",
                            {
                                month: "short",
                                year: "2-digit",
                                timeZone: "UTC",
                            }
                        ),

                        paidAmount:
                            (payment?.totalCents || 0) / 100,

                        paidBookings:
                            payment?.paidBookings || 0,
                    });
                }

                res.set("Cache-Control", "no-store");

                res.send({
                    summary: {
                        totalListings,
                        approvedListings,
                        pendingListings,
                        rejectedListings,

                        totalPaidBookings,
                        activeRentals,

                        paidRentalValue:
                            (paymentTotals[0]?.totalCents || 0) /
                            100,
                    },

                    equipmentByStatus: [
                        {
                            status: "approved",
                            name: "Approved",
                            count: approvedListings,
                        },
                        {
                            status: "pending",
                            name: "Pending",
                            count: pendingListings,
                        },
                        {
                            status: "rejected",
                            name: "Rejected",
                            count: rejectedListings,
                        },
                    ],

                    monthlyPayments,
                    currency: "usd",
                });
            } catch (error) {
                console.error(
                    "Load owner analytics failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load dashboard analytics. Please try again.",
                });
            }
        }
    );
};