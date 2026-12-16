const PROTECTED_TERMS = new Set([
  // Mumbai areas, landmarks & hospital names
  'mumbai', 'bombay', 'powai', 'hiranandani', 'bhandup', 'lbs', 'mulund', 'thane',
  'sion', 'parel', 'bandra', 'vikhroli', 'vikroli', 'andheri', 'dadar', 'kurla',
  'ghatkopar', 'colaba', 'chembur', 'borivali', 'goregaon', 'worli', 'byculla',
  'kandivali', 'malad', 'santacruz', 'juhu', 'kanjurmarg', 'nahur', 'matunga',
  'wadala', 'mankhurd', 'fortis', 'jupiter', 'lilavati', 'kem', 'ltmgh', 'iit',
  'gardens', 'marg', 'road', 'gate', 'station', 'bridge', 'highway', 'hospital',
  // Clinical, Hinglish & relationship words
  'patient', 'caller', 'emergency', 'ambulance', 'doctor', 'nurse', 'sir', 'madam',
  'papa', 'mummy', 'mama', 'chacha', 'mama', 'dada', 'nana', 'nani', 'dadi', 'baba',
  'father', 'mother', 'brother', 'sister', 'friend', 'worker', 'cyclist', 'child',
  'baby', 'boy', 'girl', 'man', 'woman', 'uncle', 'aunty', 'bhai', 'didi', 'husband',
  'wife', 'son', 'daughter', 'chest', 'pain', 'dard', 'burn', 'burns', 'blast',
  'fire', 'aag', 'fracture', 'bleed', 'bleeding', 'khoon', 'accident', 'stroke',
  'seizure', 'fits', 'mirgi', 'unconscious', 'behosh', 'conscious', 'faint', 'saans',
  'breath', 'breathing', 'asthma', 'choking', 'poison', 'zeher', 'snake', 'saamp',
  'cobra', 'viper', 'krait', 'dog', 'kutta', 'bite', 'rabies', 'scorpion', 'bichhoo',
  'drown', 'heatstroke', 'sugar', 'diabetic', 'vomit', 'fever', 'bukhar', 'overdose',
  'pregnant', 'labor', 'delivery', 'injury', 'wound', 'dizzy', 'chakkar', 'trauma',
  'shock', 'allergy', 'anaphylaxis', 'swelling', 'fall', 'slip', 'deep', 'minor',
  'severe', 'acute', 'critical', 'urgent', 'stable', 'help', 'please', 'jaldi',
  'bhejo', 'hello', 'near', 'paas', 'left', 'right', 'arm', 'leg', 'wrist', 'knee',
  'head', 'neck', 'face', 'back', 'hand', 'haath', 'sar', 'chot', 'paseena', 'sweat',
  'ward', 'icu', 'stemi', 'english', 'hindi', 'hinglish', 'yes', 'no', 'none', 'nil',
  'having', 'experiencing', 'complaining', 'fell', 'slipped', 'hit', 'injured', 'hurt',
]);

const COMMON_HUMAN_NAMES = new Set([
  // User-cited examples + Indian names
  'rajesh', 'mahesh', 'riya', 'eric', 'john',
  'aarav', 'aarti', 'abhishek', 'aditya', 'ajay', 'akash', 'akhil', 'alok', 'amit',
  'amitabh', 'amrita', 'anand', 'ananya', 'anil', 'anita', 'anjali', 'ankit', 'ankita',
  'anshul', 'anurag', 'aparna', 'arjun', 'arnav', 'arun', 'arvind', 'asha', 'ashish',
  'ashok', 'ashwin', 'ashwini', 'asif', 'atul', 'avinash', 'ayush', 'ayushi', 'babita',
  'balaji', 'bharat', 'bhavesh', 'bhavna', 'bhupendra', 'bikram', 'bimal', 'binod',
  'brijesh', 'chandan', 'chandni', 'chandra', 'chetan', 'chirag', 'damodar', 'darshan',
  'deepak', 'deepika', 'devendra', 'devika', 'dharmendra', 'dhruv', 'dinesh', 'divya',
  'ekta', 'farhan', 'farida', 'ganesh', 'gaurav', 'gautam', 'geeta', 'girish', 'gopal',
  'govind', 'gulshan', 'harish', 'hemant', 'hitesh', 'imran', 'inder', 'indira',
  'irfan', 'isha', 'ishaan', 'jagdish', 'jaideep', 'jatin', 'jaya', 'jayant', 'jayesh',
  'jigar', 'jitendra', 'juhi', 'jyoti', 'kabir', 'kailash', 'kajal', 'kalpana', 'kalyan',
  'kamal', 'kamlesh', 'kanchan', 'kapil', 'karan', 'karthik', 'kartik', 'kashish',
  'kaushik', 'kavita', 'kedar', 'keshav', 'khushi', 'kiran', 'kirti', 'kishan',
  'kishore', 'komal', 'krishna', 'kriti', 'kritika', 'kuldeep', 'kunal', 'kusum',
  'lakshman', 'lakshmi', 'lalit', 'lata', 'laxmi', 'lokesh', 'madhav', 'madhu',
  'madhuri', 'mahavir', 'mahendra', 'mahima', 'malini', 'mamta', 'manav', 'mandeep',
  'manish', 'manisha', 'manju', 'manoj', 'mansi', 'mayank', 'meena', 'meenakshi',
  'meera', 'megha', 'mihir', 'milind', 'mitali', 'mithun', 'mohammed', 'mohan',
  'mohit', 'mona', 'monika', 'mukesh', 'mukund', 'murali', 'muskan', 'naina', 'nakul',
  'namita', 'nandini', 'naresh', 'naveen', 'navin', 'neelam', 'neeraj', 'neha', 'nidhi',
  'niharika', 'nikhil', 'nikita', 'nilam', 'nilesh', 'nirmala', 'nisha', 'nishant',
  'nitin', 'nivedita', 'omkar', 'pankaj', 'paresh', 'parth', 'pavan', 'pawan', 'payal',
  'piyush', 'pooja', 'poonam', 'prabha', 'prabhat', 'pradeep', 'pradip', 'pragya',
  'prakash', 'pramod', 'pranav', 'prasad', 'prashant', 'pratap', 'prateek', 'pratik',
  'pratima', 'praveen', 'pravin', 'preeti', 'prerna', 'priya', 'priyanka', 'puja',
  'puneet', 'punit', 'pushpa', 'rachna', 'radha', 'radhika', 'raghav', 'ragini',
  'rahul', 'rajat', 'rajeev', 'rajendra', 'rajeshwari', 'rajiv', 'rajni', 'rakesh',
  'raman', 'ramesh', 'ranjan', 'ranjana', 'ranjeet', 'ranjit', 'rashmi', 'ravi',
  'ravindra', 'rekha', 'renu', 'renuka', 'reshma', 'richa', 'riddhi', 'rishi',
  'rishabh', 'rita', 'ritesh', 'ritika', 'rohan', 'rohit', 'roshni', 'ruchi', 'rupali',
  'rupesh', 'sachin', 'sadhana', 'sahil', 'sajid', 'sakshi', 'salman', 'saloni',
  'sameer', 'samir', 'sandeep', 'sandhya', 'sangeeta', 'sanjay', 'sanjeev', 'sanjiv',
  'sanket', 'santosh', 'sapna', 'sarika', 'sarita', 'saroj', 'satish', 'satyam',
  'saurabh', 'savita', 'seema', 'shabnam', 'shailesh', 'shalini', 'shankar', 'shanta',
  'shanti', 'shashi', 'sheetal', 'shekhar', 'shilpa', 'shivam', 'shivani', 'shobha',
  'shradha', 'shraddha', 'shreya', 'shreyas', 'shrikanth', 'shristi', 'shruti',
  'shubham', 'shubhangi', 'shweta', 'siddharth', 'siddhi', 'simran', 'sneha', 'soham',
  'sohan', 'sonal', 'sonali', 'sonia', 'soniya', 'sonu', 'sourabh', 'subhash',
  'suchitra', 'sudha', 'sudhir', 'sujata', 'sujit', 'sukanya', 'suman', 'sumit',
  'sunanda', 'sundeep', 'sunil', 'sunita', 'supriya', 'suraj', 'surekha', 'surendra',
  'suresh', 'surya', 'sushil', 'sushma', 'swapna', 'swapnil', 'swati', 'tanvi', 'tanya',
  'tapan', 'tarun', 'tejas', 'tina', 'trisha', 'tushar', 'uday', 'uma', 'umesh',
  'upasana', 'urvashi', 'usha', 'utkarsh', 'vaibhav', 'vaishali', 'vandana', 'varsha',
  'varun', 'vasant', 'vedant', 'veena', 'vibha', 'vidya', 'vijay', 'vijaya', 'vikas',
  'vikash', 'vikram', 'vikrant', 'vilas', 'vimal', 'vinay', 'vineet', 'vinod', 'vipin',
  'vipul', 'virat', 'vishal', 'vishnu', 'vivek', 'yash', 'yashwant', 'yogesh', 'zaid',
  'zoya',
  // Common Indian surnames (unambiguous)
  'sharma', 'verma', 'gupta', 'kulkarni', 'deshmukh', 'shinde', 'chavan', 'jadhav',
  'kapoor', 'malhotra', 'agarwal', 'bhatia', 'chopra', 'mehta', 'patel', 'joshi',
  'patil', 'pawar', 'iyer', 'menon', 'nair', 'shaikh', 'ansari', 'subramanian',
  // Common international names (unambiguous)
  'aaron', 'adam', 'adrian', 'alan', 'albert', 'alex', 'alexander', 'alice', 'alicia',
  'alison', 'allen', 'amanda', 'amy', 'andrea', 'andrew', 'angela', 'anthony', 'arthur',
  'ashley', 'austin', 'barbara', 'barry', 'benjamin', 'bernard', 'beth', 'betty',
  'beverly', 'billy', 'brad', 'brandon', 'brenda', 'brian', 'brittany', 'bruce',
  'bryan', 'carl', 'carol', 'caroline', 'catherine', 'charles', 'charlie', 'charlotte',
  'chloe', 'chris', 'christian', 'christina', 'christine', 'christopher', 'claire',
  'clara', 'colin', 'connor', 'craig', 'cynthia', 'daniel', 'danielle', 'darren',
  'david', 'deborah', 'dennis', 'derek', 'diana', 'diane', 'donald', 'donna', 'dorothy',
  'douglas', 'dylan', 'edward', 'eleanor', 'elena', 'elizabeth', 'ellen', 'emily',
  'emma', 'erica', 'erik', 'ethan', 'eugene', 'evelyn', 'fiona', 'frances', 'francis',
  'fred', 'gabriel', 'garry', 'gary', 'gavin', 'george', 'gerald', 'graham', 'gregory',
  'hannah', 'harold', 'harry', 'heather', 'helen', 'henry', 'hillary', 'howard', 'ian',
  'irene', 'isaac', 'isabella', 'jack', 'jacob', 'jacqueline', 'james', 'jamie', 'jane',
  'janet', 'janice', 'jason', 'jeff', 'jeffrey', 'jennifer', 'jenny', 'jeremy', 'jerry',
  'jessica', 'jillian', 'jimmy', 'joan', 'joanne', 'joe', 'joel', 'johnny', 'jonathan',
  'jordan', 'joseph', 'joshua', 'julia', 'julie', 'justin', 'karen', 'katherine',
  'kathleen', 'katie', 'keith', 'kelly', 'kenneth', 'kevin', 'kimberly', 'kyle',
  'larry', 'laura', 'lauren', 'lawrence', 'leonard', 'liam', 'linda', 'lisa', 'logan',
  'lori', 'louis', 'louise', 'lucas', 'lucy', 'luke', 'lynn', 'madison', 'malcolm',
  'margaret', 'maria', 'marie', 'marilyn', 'martha', 'martin', 'mary', 'matthew',
  'megan', 'melanie', 'melissa', 'michael', 'michelle', 'monica', 'morgan', 'nancy',
  'natalie', 'nathan', 'neil', 'nicholas', 'nicole', 'nigel', 'noah', 'norman',
  'oliver', 'olivia', 'oscar', 'owen', 'pamela', 'patricia', 'patrick', 'paul', 'paula',
  'peter', 'philip', 'phillip', 'rachel', 'ralph', 'raymond', 'rebecca', 'richard',
  'robert', 'roberto', 'robin', 'roger', 'ronald', 'russell', 'ruth', 'ryan',
  'samantha', 'samuel', 'sandra', 'sara', 'sarah', 'scott', 'sean', 'sharon', 'shawn',
  'shirley', 'simon', 'sophia', 'sophie', 'stacey', 'stephanie', 'stephen', 'steve',
  'steven', 'stuart', 'susan', 'suzanne', 'teresa', 'terry', 'theresa', 'thomas',
  'timothy', 'todd', 'tommy', 'tony', 'tracy', 'trevor', 'tyler', 'valerie', 'vanessa',
  'victor', 'victoria', 'vincent', 'virginia', 'walter', 'wayne', 'wendy', 'william',
  'zachary',
]);

function isProtectedWord(word: string): boolean {
  return PROTECTED_TERMS.has(word.toLowerCase());
}

/**
 * Removes personal human names from emergency call transcripts for caller/patient privacy.
 * Preserves medical terms, relationship words (papa, worker, friend), and Mumbai landmarks.
 */
export function stripHumanNamesFromTranscript(
  raw: string,
  options?: { onlyCompletedWords?: boolean }
): string {
  if (!raw) return '';

  const onlyCompletedWords = Boolean(options?.onlyCompletedWords);
  // If user is mid-word while typing, preserve the unfinished trailing token untouched
  let head = raw;
  let trailingIncomplete = '';
  if (onlyCompletedWords) {
    const match = raw.match(/([a-zA-Z]+)$/);
    if (match) {
      trailingIncomplete = match[1];
      head = raw.slice(0, raw.length - trailingIncomplete.length);
    }
  }

  let cleaned = head;

  // 1. Strip honorific + capitalized/unknown human name (e.g., "Mr. Sharma", "Smt Riya", "Shri Xyz")
  cleaned = cleaned.replace(
    /\b(?:mr|mrs|ms|miss|shri|smt)\.?\s+([A-Za-z]{2,})(?:\s+([A-Z][a-z]{2,}))?/gi,
    (full, w1: string, w2?: string) => {
      if (isProtectedWord(w1)) return full;
      if (w2 && !isProtectedWord(w2)) return '';
      return '';
    }
  );

  // 2. Strip explicit self-introduction / name declarations ("my name is <Name>", "mera naam <Name> hai")
  cleaned = cleaned.replace(
    /\b(?:my\s+name\s+is|patient(?:'s)?\s+name\s+is|patient\s+name\s*:|caller\s+name\s*:|name\s*:|mera\s+naam|naam)\s+([A-Za-z]{2,})(?:\s+(?:hai|he)\b)?/gi,
    (full, candidate: string) => {
      if (isProtectedWord(candidate)) return full;
      return '';
    }
  );

  // 3. Strip "this is <Name> speaking/calling"
  cleaned = cleaned.replace(
    /\bthis\s+is\s+([A-Za-z]{2,})\s+(?=speaking|calling)\b/gi,
    (full, candidate: string) => {
      if (isProtectedWord(candidate)) return full;
      return 'this is ';
    }
  );

  // 4. Strip any known human first/last names anywhere in the transcript (possessive or plain)
  cleaned = cleaned.replace(/\b([A-Za-z]+)(?:'s)?\b/g, (full, word: string) => {
    const lower = word.toLowerCase();
    if (isProtectedWord(lower)) return full;
    if (COMMON_HUMAN_NAMES.has(lower)) return '';
    return full;
  });

  // 5. Tidy spacing/punctuation left behind by removed names without touching trailing spaces if typing
  const hadLeadingSpace = /^\s/.test(cleaned);
  const hadTrailingSpace = /\s$/.test(cleaned);
  cleaned = cleaned
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([,.;!?])\s*[,;]+/g, '$1')
    .replace(/^\s*[,;]+\s*/, '')
    .replace(/ {2,}/g, ' ');

  if (!hadLeadingSpace) cleaned = cleaned.replace(/^ +/, '');
  if (!hadTrailingSpace && !trailingIncomplete) cleaned = cleaned.replace(/ +$/, '');

  const combined = `${cleaned}${trailingIncomplete}`;
  return onlyCompletedWords ? combined.replace(/ {2,}/g, ' ') : combined.trim();
}
