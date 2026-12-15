const first = ["Aarav","Diya","Vihaan","Ananya","Arjun","Isha","Kabir","Meera","Rohan","Saanvi","Aditya","Kavya","Nikhil","Priya","Siddharth","Neha","Varun","Pooja","Karthik","Shreya","Manish","Ritika","Akash","Divya","Harsh","Sneha","Yash","Anjali","Rahul","Swati"];
const last = ["Sharma","Patil","Iyer","Reddy","Gupta","Deshmukh","Nair","Kulkarni","Verma","Joshi","Menon","Rao","Bhat","Singh","Chopra","Das","Pillai","Kapoor","Mehta","Shetty","Bose"];
export const STATES = { Pune: "Maharashtra", Mumbai: "Maharashtra", Bangalore: "Karnataka", Hyderabad: "Telangana", Delhi: "Delhi" };
const positions = ["Software Engineer","Sales Executive","HR Associate","Data Analyst","Support Specialist","Marketing Executive"];
const sources = ["Naukri","LinkedIn","Referral","Walk-in","Job Fair"];

// Deterministic fake candidates. `n` must be unique across all calls so phones and emails never collide.
export function candidate(n, location) {
  const name = `${first[n % first.length]} ${last[(n * 5) % last.length]}`;
  return {
    candidate_name: name,
    email: `${name.toLowerCase().replace(" ", ".")}${n}@example.com`,
    phone: `+91 90000 ${String(10000 + n)}`,
    location, city: location, state: STATES[location],
    source: sources[(n * 3) % sources.length],
    job_role: positions[n % positions.length],
    custom_fields: {},
  };
}
