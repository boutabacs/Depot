const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

const generateInvoice = async (order, user, productsWithDetails) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50 });
      const buffers = [];

      doc.on("data", (chunk) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", (err) => reject(err));

      // Header
      doc
        .fillColor("#444444")
        .fontSize(20)
        .text("DEPOT STORE", 50, 57)
        .fontSize(10)
        .text("DEPOT STORE.", 200, 50, { align: "right" })
        .text("123 Street Address", 200, 65, { align: "right" })
        .text("Casablanca, Morocco", 200, 80, { align: "right" })
        .moveDown();

      // Horizontal Line
      doc.strokeColor("#aaaaaa").lineWidth(1).moveTo(50, 100).lineTo(550, 100).stroke();

      // Customer Info
      const customerTop = 130;
      doc
        .fontSize(10)
        .text("Invoice Number:", 50, customerTop)
        .font("Helvetica-Bold")
        .text(order._id.toString().toUpperCase(), 150, customerTop)
        .font("Helvetica")
        .text("Invoice Date:", 50, customerTop + 15)
        .text(new Date(order.createdAt).toLocaleDateString(), 150, customerTop + 15)
        .text("Balance Due:", 50, customerTop + 30)
        .text(`$${order.amount.toFixed(2)}`, 150, customerTop + 30)

        .font("Helvetica-Bold")
        .text(user.username || "Customer", 300, customerTop)
        .font("Helvetica")
        .text(order.address.line1 || "", 300, customerTop + 15)
        .text(`${order.address.city || ""}, ${order.address.country || ""}`, 300, customerTop + 30)
        .moveDown();

      // Table Header
      const tableTop = 200;
      doc.font("Helvetica-Bold");
      generateTableRow(doc, tableTop, "Item", "Quantity", "Price", "Total");
      generateHr(doc, tableTop + 20);
      doc.font("Helvetica");

      // Table Body
      let position = tableTop + 30;
      productsWithDetails.forEach((item, index) => {
        generateTableRow(
          doc,
          position,
          item.title,
          item.quantity.toString(),
          `$${item.price.toFixed(2)}`,
          `$${(item.price * item.quantity).toFixed(2)}`
        );
        generateHr(doc, position + 20);
        position += 30;
      });

      // Subtotal & Total
      const subtotalPosition = position + 20;
      generateTableRow(
        doc,
        subtotalPosition,
        "",
        "",
        "Total Amount",
        `$${order.amount.toFixed(2)}`
      );

      // Footer
      doc
        .fontSize(10)
        .text("Payment is due within 15 days. Thank you for your business.", 50, 700, {
          align: "center",
          width: 500,
        });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

function generateTableRow(doc, y, item, quantity, price, total) {
  doc
    .fontSize(10)
    .text(item, 50, y)
    .text(quantity, 280, y, { width: 90, align: "right" })
    .text(price, 370, y, { width: 90, align: "right" })
    .text(total, 0, y, { align: "right" });
}

function generateHr(doc, y) {
  doc.strokeColor("#eeeeee").lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();
}

module.exports = { generateInvoice };
