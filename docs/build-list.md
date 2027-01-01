# Build list

Everything still to build, in this order. An item is ticked only when it is built, has tests, and was reviewed.

## Group 1: no lost sales
- [x] 1.1 Alert the seller when a customer writes while the AI is paused, and when order details follow within the quiet time
- [x] 1.2 Customer photos and files sent to the shop's bot can be opened by the seller, in Telegram and in Conversations
- [x] 1.3 The AI knows which product is meant: a reply to a post, a quoted message, "Ask the shop", "Ask a question"
- [x] 1.4 The seller answers a customer by replying to the alert in Telegram
- [x] 1.5 Edited sizes and details in a channel post reach the product
- [x] 1.6 Setup asks about delivery and payment, and they can be changed later

## Group 2: orders
- [x] 2.1 A saved order: products, quantities, total, phone, address (prices always from the shop's list)
- [x] 2.2 Orders from the bot, the Shop window, the seller's own account and the chat page
- [x] 2.3 The seller confirms or cancels with one button, in Telegram and on the site; the customer gets a message
- [x] 2.4 On the way and delivered; the AI can answer "where is my order?"
- [x] 2.5 How to pay is shown after confirming; a receipt photo is linked to the order; the seller marks it paid
- [x] 2.6 Orders page, and sales in birr on the dashboard

## Group 3: better every day
- [x] 3.1 Sizes and colours that can be sold out one by one
- [x] 3.2 Sending photos from Conversations
- [x] 3.3 Opening the chat from a lead
- [x] 3.4 One switch to turn the AI off for the whole shop
- [x] 3.5 Help and feedback for sellers
- [x] 3.6 Weekly report in Telegram
- [x] 3.7 Chat page customers can come back to their chat, or go on in Telegram

## Group 4: running Sellumi.ai
- [x] 4.1 Owner page: all shops and how they are doing
- [x] 4.2 Pausing a shop
- [x] 4.3 Plans: trial, paid until, a daily AI limit for each shop
- [x] 4.4 Paying each month: payment details, "I have paid", confirmed by the owner

## Group 5: the rest
- [x] 5.1 Bookings: the customer hears that a booking is confirmed or cancelled
- [x] 5.2 Helpers: inviting a person to the shop
- [ ] 5.3 Checking telebirr payments automatically (needs access from telebirr or a partner first)

## Group 6: before launch
Done one at a time, from the top.
- [x] 6.2 More than one photo for each product
- [ ] 6.3 Delivery prices by area, added to the total before the customer orders
- [x] 6.4 How many are left: counted down by confirmed orders, sold out at zero
- [ ] 6.5 Return, refund and delivery terms, shown to the customer before they order [1]
- [ ] 6.6 The payment's transaction number saved with the order, with a warning when it was used before [2]
- [ ] 6.7 A reminder to the seller about orders and bookings that wait, and a warning when their Telegram alerts are off (found in the code)
- [ ] 6.8 A copy of one customer's data, and the orders as a spreadsheet [3]

## Group 7: after the first shops use it
What those shops ask for can change this order.
- [ ] 7.1 Sale prices: the old price crossed out, with an end date
- [ ] 7.2 Sharing: the shop's name and picture when its link is sent, and a QR code to print
- [ ] 7.3 "Order again" for returning customers
- [ ] 7.4 Messages about new products, only to customers who agreed to them
- [ ] 7.5 Ratings from customers whose order was delivered
- [ ] 7.6 Amharic for customers: the shop window and the chat page in Amharic or English, chosen by the customer, once a native speaker can check the words (was 6.1)
- [ ] 7.7 A delivered order marked as returned and refunded [1]
- [ ] 7.8 A deposit or part payment, showing what is still owed [4]
- [ ] 7.9 The shop notes a buyer who did not take an order, or blocks a fake one [4]
- [ ] 7.10 The seller adds a sale made by phone or in the shop, so that stock and figures stay right [5]
- [ ] 7.11 A product posted from the app to the shop's channel, with an Order button [6]
- [ ] 7.12 Buyers offer a price, and the owner accepts or refuses it [7]

## Needs a person, not code
- [ ] OK to go live: `finish-app` into `stage-2-foundations`, with a backup of the live database first
- [ ] `ADMIN_EMAILS` in Vercel
- [ ] Gemini billing
- [ ] A test with real Telegram chats
- [ ] A native speaker checks all Amharic texts
- [ ] Legal advice on where customers' data is kept
- [ ] Ask the same lawyer: must we register with the data authority, and how do we report a leak within 72 hours? [3]
- [ ] Ask an accountant: must the shops or Sellumi.ai issue official e-invoices? [8]
- [ ] Ask telebirr for access (for 5.3)
- [ ] 3 to 5 real shops using it every week

## Where the ideas come from
Researched on 2027-01-01. Web pages can be wrong or old: check a legal point with a lawyer before acting on it.

1. Commentary on e-commerce law: https://www.thereporterethiopia.com/51498/
2. Fake payment screenshots: https://links.et/guides/fake-payment-screenshots-ethiopia
3. Data protection law 1321/2024: https://www.kiyalaw.com/insights/data-protection-proclamation-1321-2024-legal-update/
4. Paying first and fake orders: https://www.thereporterethiopia.com/26781/ and https://www.maxmegroup.com/learn/cash-on-delivery-ghana-fake-orders
5. What other shop tools record: https://www.catlog.shop/record-keeping
6. Another Telegram shop tool: https://sh0p.bot/en/features
7. Survey on bargaining: https://rsisinternational.org/journals/ijriss/uploads/vol10-iss7-pg8490-8501-202608_pdf.pdf
8. E-invoice rule: https://www.stockmarket.et/no-qr-no-sale-ethiopias-e-invoice-rule-is-here-is-your-business-ready/
