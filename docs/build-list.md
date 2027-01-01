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
- [ ] 6.2 More than one photo for each product
- [ ] 6.3 Delivery prices by area, added to the total before the customer orders
- [ ] 6.4 How many are left: counted down by confirmed orders, sold out at zero

## Group 7: after the first shops use it
What those shops ask for can change this order.
- [ ] 7.1 Sale prices: the old price crossed out, with an end date
- [ ] 7.2 Sharing: the shop's name and picture when its link is sent, and a QR code to print
- [ ] 7.3 "Order again" for returning customers
- [ ] 7.4 Messages about new products, only to customers who agreed to them
- [ ] 7.5 Ratings from customers whose order was delivered
- [ ] 7.6 Amharic for customers: the shop window and the chat page in Amharic or English, chosen by the customer, once a native speaker can check the words (was 6.1)

## Needs a person, not code
- [ ] OK to go live: `finish-app` into `stage-2-foundations`, with a backup of the live database first
- [ ] `ADMIN_EMAILS` in Vercel
- [ ] Gemini billing
- [ ] A test with real Telegram chats
- [ ] A native speaker checks all Amharic texts
- [ ] Legal advice on where customers' data is kept
- [ ] Ask telebirr for access (for 5.3)
- [ ] 3 to 5 real shops using it every week
