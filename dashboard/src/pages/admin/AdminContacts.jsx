import React, { useState, useEffect } from "react";
import { userRequest } from "../../api/axios";
import { BiMailSend, BiTrash, BiCheckCircle, BiTime } from "react-icons/bi";

const AdminContacts = () => {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [replyModal, setReplyModal] = useState({ show: false, contact: null });
  const [replyMessage, setReplyMessage] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const fetchContacts = async () => {
    setLoading(true);
    try {
      const res = await userRequest.get("/contact");
      setContacts(res.data);
    } catch (err) {
      console.error("Error fetching contacts:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, []);

  const handleDelete = async (id) => {
    if (window.confirm("Are you sure you want to delete this message?")) {
      try {
        await userRequest.delete(`/contact/${id}`);
        setContacts(contacts.filter((c) => c._id !== id));
      } catch (err) {
        console.error("Error deleting contact:", err);
      }
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    setSendingReply(true);
    try {
      await userRequest.post(`/contact/reply/${replyModal.contact._id}`, {
        replyMessage,
      });
      alert("Reply sent successfully!");
      setReplyModal({ show: false, contact: null });
      setReplyMessage("");
      fetchContacts();
    } catch (err) {
      console.error("Error sending reply:", err);
      alert("Failed to send reply.");
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-bold text-gray-800">Customer Messages</h1>
        <span className="bg-gray-100 text-gray-600 px-4 py-2 rounded-full text-sm font-medium">
          Total: {contacts.length}
        </span>
      </div>

      {loading ? (
        <div className="text-center py-20 text-gray-500">Loading messages...</div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {contacts.map((contact) => (
            <div
              key={contact._id}
              className={`bg-white p-6 rounded-xl border transition-all ${
                contact.replied ? "border-green-100 bg-green-50/10" : "border-gray-100 hover:shadow-md"
              }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-4">
                  <div className={`p-3 rounded-full ${contact.replied ? "bg-green-100 text-green-600" : "bg-blue-100 text-blue-600"}`}>
                    <BiMailSend className="text-xl" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800">{contact.name}</h3>
                    <p className="text-sm text-gray-500">{contact.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    <BiTime /> {new Date(contact.createdAt).toLocaleString()}
                  </span>
                  {contact.replied && (
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-green-600 bg-green-100 px-2 py-1 rounded">
                      <BiCheckCircle /> Replied
                    </span>
                  )}
                </div>
              </div>

              <div className="mb-6">
                <h4 className="text-sm font-bold text-gray-700 mb-2 uppercase tracking-wider text-[10px]">
                  Subject: {contact.subject}
                </h4>
                <p className="text-gray-600 text-sm bg-white p-4 rounded border border-gray-50 italic">
                  "{contact.message}"
                </p>
              </div>

              {contact.replied && (
                <div className="mb-6 bg-white p-4 rounded border border-green-50">
                  <h4 className="text-[10px] font-bold text-green-600 mb-2 uppercase tracking-wider">
                    Your Reply:
                  </h4>
                  <p className="text-gray-600 text-sm">
                    {contact.replyMessage}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-2">
                    Replied on: {new Date(contact.repliedAt).toLocaleString()}
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => handleDelete(contact._id)}
                  className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                  title="Delete Message"
                >
                  <BiTrash className="text-xl" />
                </button>
                {!contact.replied && (
                  <button
                    onClick={() => setReplyModal({ show: true, contact })}
                    className="bg-black text-white px-6 py-2 rounded-lg text-sm font-bold hover:bg-gray-800 transition-all"
                  >
                    Reply
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reply Modal */}
      {replyModal.show && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-6">
          <div className="bg-white rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl animate-scaleIn">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <div>
                <h2 className="text-lg font-bold text-gray-800">Reply to Message</h2>
                <p className="text-sm text-gray-500">To: {replyModal.contact.email}</p>
              </div>
              <button
                onClick={() => setReplyModal({ show: false, contact: null })}
                className="text-gray-400 hover:text-black transition-colors"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleReply}>
              <div className="p-6 space-y-4">
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 italic text-sm text-gray-600">
                  "{replyModal.contact.message}"
                </div>
                <textarea
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="Type your reply here..."
                  required
                  rows="8"
                  className="w-full border border-gray-200 rounded-xl p-4 focus:outline-none focus:ring-2 focus:ring-black/5 transition-all resize-none"
                ></textarea>
              </div>
              <div className="p-6 bg-gray-50 border-t border-gray-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReplyModal({ show: false, contact: null })}
                  className="px-6 py-2 text-sm font-bold text-gray-600 hover:text-black transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingReply}
                  className="bg-black text-white px-8 py-2 rounded-lg text-sm font-bold hover:bg-gray-800 transition-all disabled:bg-gray-400"
                >
                  {sendingReply ? "Sending Email..." : "Send Reply"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminContacts;
