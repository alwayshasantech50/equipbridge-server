import { verifyAdmin } from "./verifyRoles.js";

export const addAdminAnalyticsRoutes = async (
    app,
    db,
    verifyToken
) => {
    const usersCollection = db.collection("user");
    const equipmentCollection = db.collection("equipment");
    const bookingsCollection = db.collection("bookings");
    const paymentsCollection = db.collection("payments");

    await paymentsCollection.createIndex({
        paymentStatus: 1,
        currency: 1,
        paidAt: -1,
    });

    await bookingsCollection.createIndex({
        paymentStatus: 1,
        bookingStatus: 1,
    });

    app.get(
        "/api/admin/analytics",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const now = new Date();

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
                    paymentStatus: "paid",
                    currency: "usd",
                };

                const [
                    userGroups,
                    equipmentGroups,
                    bookingGroups,
                    paymentTotals,
                    monthlyTotals,
                ] = await Promise.all([
                    usersCollection
                        .aggregate([
                            {
                                $group: {
                                    _id: "$role",
                                    count: { $sum: 1 },
                                },
                            },
                        ])
                        .toArray(),

                    equipmentCollection
                        .aggregate([
                            {
                                $group: {
                                    _id: "$status",
                                    count: { $sum: 1 },
                                },
                            },
                        ])
                        .toArray(),

                    bookingsCollection
                        .aggregate([
                            {
                                $match: {
                                    paymentStatus: "paid",
                                },
                            },
                            {
                                $group: {
                                    _id: "$bookingStatus",
                                    count: { $sum: 1 },
                                },
                            },
                        ])
                        .toArray(),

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

                const getCount = (groups, value) => {
                    const group = groups.find(
                        (item) => item._id === value
                    );

                    return group?.count || 0;
                };

                const countTotal = (groups) => {
                    return groups.reduce(
                        (total, item) => total + item.count,
                        0
                    );
                };

                const totalCustomers = getCount(
                    userGroups,
                    "customer"
                );

                const totalOwners = getCount(
                    userGroups,
                    "owner"
                );

                const totalAdmins = getCount(
                    userGroups,
                    "admin"
                );

                const approvedListings = getCount(
                    equipmentGroups,
                    "approved"
                );

                const pendingListings = getCount(
                    equipmentGroups,
                    "pending"
                );

                const rejectedListings = getCount(
                    equipmentGroups,
                    "rejected"
                );

                const activeRentals = getCount(
                    bookingGroups,
                    "active"
                );

                const completedRentals = getCount(
                    bookingGroups,
                    "completed"
                );

                const monthlyPayments = [];

                // Keep all six months, including months without payments.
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
                        totalUsers: countTotal(userGroups),
                        totalCustomers,
                        totalOwners,
                        totalAdmins,

                        totalListings:
                            countTotal(equipmentGroups),

                        approvedListings,
                        pendingListings,
                        rejectedListings,

                        totalPaidBookings:
                            countTotal(bookingGroups),

                        activeRentals,
                        completedRentals,

                        paidRentalValue:
                            (paymentTotals[0]?.totalCents || 0) /
                            100,
                    },

                    usersByRole: [
                        {
                            role: "customer",
                            name: "Customers",
                            count: totalCustomers,
                        },
                        {
                            role: "owner",
                            name: "Owners",
                            count: totalOwners,
                        },
                        {
                            role: "admin",
                            name: "Admins",
                            count: totalAdmins,
                        },
                    ],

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
                    "Load admin analytics failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load platform analytics. Please try again.",
                });
            }
        }
    );
};