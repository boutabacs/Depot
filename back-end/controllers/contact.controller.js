const contacts = require("../db/contacts");
const sendEmail = require("../utils/sendEmail");

// create
const createContact = async (req, res) => {
  try {
    const savedContact = await contacts.create(req.body);
    res.status(200).json(savedContact);
  } catch (err) {
    res.status(500).json(err);
  }
};

// get all
const getAllContacts = async (req, res) => {
  try {
    const list = await contacts.findAll();
    res.status(200).json(list);
  } catch (err) {
    res.status(500).json(err);
  }
};

// reply
const replyContact = async (req, res) => {
  const { replyMessage } = req.body;
  try {
    const contact = await contacts.findById(req.params.id);
    if (!contact) return res.status(404).json("Contact message not found!");

    // Send email reply
    await sendEmail({
      email: contact.email,
      subject: `Re: ${contact.subject} - DEPOT Store Support`,
      html: `
        <div style="font-family: 'Catamaran', sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
          <h1 style="text-align: center; color: #000; letter-spacing: 0.2em; text-transform: uppercase;">Réponse du Support DEPOT Store</h1>
          <p>Bonjour ${contact.name},</p>
          <p>Nous avons bien reçu votre message concernant <strong>"${contact.subject}"</strong>.</p>
          <div style="background-color: #f9f9f9; padding: 15px; margin: 20px 0; border-left: 4px solid #000;">
            <p style="margin: 0; font-style: italic;">"${contact.message}"</p>
          </div>
          <p>Voici notre réponse :</p>
          <p style="line-height: 1.6;">${replyMessage}</p>
          <p style="margin-top: 40px; font-size: 12px; color: #999;">Si vous avez d'autres questions, n'hésitez pas à nous contacter.</p>
          <p style="font-size: 12px; color: #999;">L'équipe DEPOT Store</p>
        </div>
      `,
    });

    const updatedContact = await contacts.update(req.params.id, {
      replied: true,
      replyMessage,
      repliedAt: new Date(),
    });

    res.status(200).json(updatedContact);
  } catch (err) {
    console.error("Reply error:", err);
    res.status(500).json(err);
  }
};

// delete
const deleteContact = async (req, res) => {
  try {
    await contacts.remove(req.params.id);
    res.status(200).json("Contact message has been deleted...");
  } catch (err) {
    res.status(500).json(err);
  }
};

module.exports = { createContact, getAllContacts, replyContact, deleteContact };
