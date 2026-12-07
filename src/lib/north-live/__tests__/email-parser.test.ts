import { describe, expect, it } from "vitest";
import { parseMessage, htmlToPlainText } from "../email-parser";

describe("email-parser", () => {
  it("parses forwarded Square and Venmo payment emails", () => {
    const sq = parseMessage({
      id: "msg_sq_1",
      subject: "Fwd: $271.40 payment received from Ryan Green",
      internalDateMs: Date.UTC(2026, 11, 7, 16, 30),
      plainBody: "",
    });
    expect(sq.k).toBe("rcv");
    expect(sq.amt).toBe("$271.40");
    expect(sq.cu).toBe("Ryan Green");
    expect(sq.d).toBe("Square");

    const vn = parseMessage({
      id: "msg_vn_1",
      subject: "Enc: Matt Stanford paid you $250.00",
      internalDateMs: Date.UTC(2026, 11, 7, 17, 0),
      plainBody: "",
    });
    expect(vn.k).toBe("rcv");
    expect(vn.amt).toBe("$250.00");
    expect(vn.cu).toBe("Matt Stanford");
    expect(vn.d).toBe("Venmo");

    const dep = parseMessage({
      id: "msg_dep_1",
      subject: "Square has sent you $1,236.02",
      internalDateMs: Date.UTC(2026, 11, 7, 18, 0),
      plainBody: "",
    });
    expect(dep.k).toBe("dep");
    expect(dep.amt).toBe("$1,236.02");
    expect(dep.cu).toBe("Square → banco");
  });

  it("parses Booking Koala reminder email with full booking metadata", () => {
    const body = `
Hi North Cleaning ATL,
Your booking is coming up soon!
Booking Id #3767
Customer Name Ryan Green
Customer Phone (404) 555-0199
Date 12/07/2026 9:00 AM - 12:00 PM
Location 123 Peachtree St NE
Apt 4B
Service Deep Cleaning
Frequency Every 2 Weeks
Professional(s) Maria Silva, Ana Costa
TOTAL $271.40
Payment Method Cash/Zelle
To view this booking click here
`;
    const msg = parseMessage({
      id: "msg_rem_1",
      subject: "Reminder: Booking #3767 coming up soon",
      internalDateMs: Date.UTC(2026, 11, 6, 22, 0),
      plainBody: body,
    });

    expect(msg.k).toBe("rem");
    expect(msg.bid).toBe("3767");
    expect(msg.bk).toEqual({
      id: "3767",
      cu: "Ryan Green",
      ph: "(404) 555-0199",
      day: "12/07/2026",
      st: 540,
      en: 720,
      ad: "123 Peachtree St NE apt 4B",
      sv: "Deep Cleaning",
      fq: "Every 2 Weeks",
      pr: ["Maria Silva", "Ana Costa"],
      to: "$271.40",
      pm: "Cash/Zelle",
    });
  });

  it("parses On the Way, Clocked In, Clocked Out, and No On the Way alerts", () => {
    const otw = parseMessage({
      id: "msg_otw",
      subject: "Maria Silva has clicked 'On the Way' for booking #3767",
      internalDateMs: Date.UTC(2026, 11, 7, 13, 40),
    });
    expect(otw.k).toBe("otw");
    expect(otw.who).toBe("Maria Silva");
    expect(otw.bid).toBe("3767");

    const cin = parseMessage({
      id: "msg_in",
      subject: "Maria Silva has clocked in for booking #3767",
      internalDateMs: Date.UTC(2026, 11, 7, 14, 2),
    });
    expect(cin.k).toBe("in");
    expect(cin.who).toBe("Maria Silva");

    const cout = parseMessage({
      id: "msg_out",
      subject: "Maria Silva has clocked out for booking #3767",
      internalDateMs: Date.UTC(2026, 11, 7, 16, 30),
    });
    expect(cout.k).toBe("out");

    const noOtw = parseMessage({
      id: "msg_no_otw",
      subject: "Provider did not click 'On the Way' for booking #3767",
      internalDateMs: Date.UTC(2026, 11, 7, 13, 55),
    });
    expect(noOtw.k).toBe("noOtw");
    expect(noOtw.bid).toBe("3767");
  });

  it("parses HTML-only Booking Modifications table with previous date/time", () => {
    const html = `
      <p>Hi North Cleaning ATL, Booking Modifications</p>
      <table>
        <tr><td>Id</td><td>1534</td></tr>
        <tr><td>Customer Name</td><td>Tyler Darnell</td></tr>
        <tr><td>Booking Address</td><td>450 Oak Rd, Marietta GA</td></tr>
        <tr><td>Date</td><td>12/08/2026 10:00 AM</td></tr>
        <tr><td>Date &amp; Time</td><td>12/08/2026 10:00 AM</td><td>12/07/2026 9:00 AM</td></tr>
        <tr><td>Professional(s)</td><td>Carla Mendes</td><td>Maria Silva</td></tr>
      </table>
    `;
    const plainFromHtml = htmlToPlainText(html);
    expect(plainFromHtml).toContain("Date & Time | 12/08/2026 10:00 AM | 12/07/2026 9:00 AM");

    const msg = parseMessage({
      id: "msg_mod_1",
      subject: "Booking #1534 was modified",
      internalDateMs: Date.UTC(2026, 11, 6, 18, 0),
      htmlBody: html,
    });

    expect(msg.k).toBe("mod");
    expect(msg.bid).toBe("1534");
    expect(msg.prev).toBe("12/07/2026");
    expect(msg.pst).toBe(540);
    expect(msg.bk?.day).toBe("12/08/2026");
    expect(msg.bk?.st).toBe(600);
    expect(msg.bk?.pr).toEqual(["Carla Mendes"]);
  });

  it("keeps cancellation requests separate from confirmed cancellations and parses reviews", () => {
    const creq = parseMessage({
      id: "msg_creq",
      subject: "Someone wants to cancel a booking",
      internalDateMs: Date.UTC(2026, 11, 7, 12, 0),
      plainBody:
        "Hi North Cleaning ATL, a customer wants to cancel. Booking Id #4010 Customer Name Shelena Walden Date 12/08/2026 1:00 PM To view",
    });
    expect(creq.k).toBe("creq");

    const rev = parseMessage({
      id: "msg_rev",
      subject: "New review for booking #3767",
      internalDateMs: Date.UTC(2026, 11, 7, 19, 0),
      plainBody:
        "Hi North Cleaning ATL, Review Details Rating 5 / 5 Customer Ryan Green Provider(s) Maria Silva Review Amazing deep clean! To view",
    });
    expect(rev.k).toBe("rev");
    expect(rev.rt).toBe(5);
    expect(rev.cu).toBe("Ryan Green");
    expect(rev.who).toBe("Maria Silva");
    expect(rev.d).toBe("Amazing deep clean!");
    expect(rev.bk).toBeUndefined();
  });

  it("prefers full htmlBody over short snippet and parses real Booking Koala reminder and modification HTML", () => {
    const remHtml = `
      <div>Hi North Cleaning ATL, Reminder mail for booking on Monday, 12/07/2026 09:00 AM.</div>
      <div>Booking Details</div>
      <div>Booking Summary</div>
      <div><div>Booking Id</div><div>1049</div></div>
      <div><div>Customer Name</div><div>Jennifer Payne</div></div>
      <div><div>Customer Phone</div><div>678-270-0398</div></div>
      <div><div>Date</div><div>12/07/2026 09:00 AM</div></div>
      <div><div>Location</div><div>3864 Hickory Rd, Canton, GA 30115, EUA</div></div>
      <div><div>Service</div><div>Standard</div></div>
      <div><div>Frequency</div><div>Biweekly (10% OFF)</div></div>
      <div><div>Professional(s)</div><div>Paula Moreira</div></div>
      <div><div>Payment Method</div><div>Zelle or Venmo</div></div>
      <div><div>TOTAL</div><div>$220.00</div></div>
      <div>To view the complete details of this booking please go here</div>
    `;

    const rem = parseMessage({
      id: "1a24bbc8a9fa6644",
      subject: "A booking is coming up soon!",
      internalDateMs: Date.UTC(2026, 11, 6, 14, 22),
      plainBody: "Hi North Cleaning ATL, Booking Id 1049 Customer Name Jennifer Payne Customer Phone 678-270-0398 Date 12/07/2026",
      htmlBody: remHtml,
    });

    expect(rem.k).toBe("rem");
    expect(rem.pv).toBe(2);
    expect(rem.bk).toMatchObject({
      id: "1049",
      cu: "Jennifer Payne",
      ph: "678-270-0398",
      day: "12/07/2026",
      st: 540,
      ad: "3864 Hickory Rd, Canton, GA 30115, EUA",
      sv: "Standard",
      fq: "Biweekly (10% OFF)",
      pr: ["Paula Moreira"],
      to: "$220.00",
      pm: "Zelle or Venmo",
    });

    const modHtml = `
      <p>Hi North Cleaning ATL, A Booking has been modified.</p>
      <table>
        <tr><td>Id</td><td>3939</td></tr>
        <tr><td>Date</td><td>Friday, 12/11/2026 12:00 PM</td></tr>
        <tr><td>Customer Name</td><td>Guadalupe Zamudio</td></tr>
        <tr><td>Booking Address</td><td>1930 Goldmine Dr Cumming, GA</td></tr>
      </table>
      <div>Booking Modifications</div>
      <table>
        <tr><td></td><td>Modified</td><td>Previous</td></tr>
        <tr><td>Date &amp; Time</td><td>12/11/2026 12:00 PM</td><td>12/08/2026 02:30 PM</td></tr>
      </table>
    `;

    const mod = parseMessage({
      id: "1a25083a3e852308",
      subject: "A booking was modified.",
      internalDateMs: Date.UTC(2026, 11, 7, 12, 38),
      htmlBody: modHtml,
    });

    expect(mod.k).toBe("mod");
    expect(mod.prev).toBe("12/08/2026");
    expect(mod.pst).toBe(14 * 60 + 30);
    expect(mod.bk?.id).toBe("3939");
    expect(mod.bk?.day).toBe("12/11/2026");
    expect(mod.bk?.st).toBe(12 * 60);
    expect(mod.bk?.cu).toBe("Guadalupe Zamudio");
  });
});
