const http = require('http');

const BASE_URL = 'http://localhost:4000';
const TOTAL_REQUESTS = 10000;
const BATCH_SIZE = 100; // Process in batches to avoid overwhelming the server

// Statistics tracking
const stats = {
  '/index1231': {
    times: [],
    totalTime: 0,
    minTime: Infinity,
    maxTime: 0,
    errors: 0
  },
  '/index2': {
    times: [],
    totalTime: 0,
    minTime: Infinity,
    maxTime: 0,
    errors: 0
  }
};

// Helper function to make HTTP request
function makeRequest(path) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const req = http.get(`${BASE_URL}${path}`, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        const endTime = Date.now();
        const clientTime = endTime - startTime;
        
        try {
          const response = JSON.parse(data);
          resolve({
            clientTime,
            serverTime: response.renderTime,
            serverAverage: response.averageTime,
            count: response.count
          });
        } catch (err) {
          reject(new Error(`Failed to parse JSON response: ${err.message}`));
        }
      });
    });
    
    req.on('error', (err) => {
      reject(err);
    });
    
    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

// Process a batch of requests
async function processBatch(endpoint, batchNumber, totalBatches) {
  const promises = [];
  
  for (let i = 0; i < BATCH_SIZE; i++) {
    promises.push(
      makeRequest(endpoint).catch(err => {
        console.error(`Error in ${endpoint} request ${batchNumber * BATCH_SIZE + i + 1}:`, err.message);
        return { error: err.message };
      })
    );
  }
  
  const results = await Promise.all(promises);
  
  // Process results
  results.forEach((result, index) => {
    if (result.error) {
      stats[endpoint].errors++;
    } else {
      const serverTime = result.serverTime;
      const clientTime = result.clientTime;
      
      stats[endpoint].times.push(serverTime);
      stats[endpoint].totalTime += serverTime;
      stats[endpoint].minTime = Math.min(stats[endpoint].minTime, serverTime);
      stats[endpoint].maxTime = Math.max(stats[endpoint].maxTime, serverTime);
    }
  });
  
  const progress = ((batchNumber + 1) / totalBatches * 100).toFixed(1);
  console.log(`📊 ${endpoint} - Batch ${batchNumber + 1}/${totalBatches} completed (${progress}%)`);
}

// Calculate statistics
function calculateStats(endpoint) {
  const data = stats[endpoint];
  const validTimes = data.times;
  
  if (validTimes.length === 0) {
    return {
      average: 0,
      median: 0,
      min: 0,
      max: 0,
      p95: 0,
      p99: 0,
      totalRequests: data.errors,
      successRate: 0
    };
  }
  
  // Sort times for percentile calculations
  const sortedTimes = [...validTimes].sort((a, b) => a - b);
  
  return {
    average: data.totalTime / validTimes.length,
    median: sortedTimes[Math.floor(sortedTimes.length / 2)],
    min: data.minTime,
    max: data.maxTime,
    p95: sortedTimes[Math.floor(sortedTimes.length * 0.95)],
    p99: sortedTimes[Math.floor(sortedTimes.length * 0.99)],
    totalRequests: validTimes.length + data.errors,
    successRate: (validTimes.length / (validTimes.length + data.errors)) * 100
  };
}

// Main execution function
async function runPerformanceTest() {
  console.log('🚀 Starting performance test...');
  console.log(`📈 Testing ${TOTAL_REQUESTS} requests per endpoint`);
  console.log(`🔧 Batch size: ${BATCH_SIZE}`);
  console.log(`🌐 Server: ${BASE_URL}`);
  console.log('');
  
  const totalBatches = Math.ceil(TOTAL_REQUESTS / BATCH_SIZE);
  const startTime = Date.now();
  
  // Test /index1231 endpoint
  console.log('📊 Testing /index1231 endpoint...');
  for (let i = 0; i < totalBatches; i++) {
    await processBatch('/index1231', i, totalBatches);
  }
  
  console.log('');
  
  // Test /index2 endpoint
  console.log('📊 Testing /index2 endpoint...');
  for (let i = 0; i < totalBatches; i++) {
    await processBatch('/index2', i, totalBatches);
  }
  
  const totalTime = Date.now() - startTime;
  
  console.log('');
  console.log('='.repeat(60));
  console.log('📊 PERFORMANCE TEST RESULTS');
  console.log('='.repeat(60));
  
  // Display results for both endpoints
  ['/index1231', '/index2'].forEach(endpoint => {
    const endpointStats = calculateStats(endpoint);
    const endpointName = endpoint;
    
    console.log(`\n🎯 ${endpointName} Results:`);
    console.log(`   Average Time: ${endpointStats.average.toFixed(2)}ms`);
    console.log(`   Median Time:  ${endpointStats.median.toFixed(2)}ms`);
    console.log(`   Min Time:     ${endpointStats.min.toFixed(2)}ms`);
    console.log(`   Max Time:     ${endpointStats.max.toFixed(2)}ms`);
    console.log(`   95th Percentile: ${endpointStats.p95.toFixed(2)}ms`);
    console.log(`   99th Percentile: ${endpointStats.p99.toFixed(2)}ms`);
    console.log(`   Total Requests: ${endpointStats.totalRequests}`);
    console.log(`   Success Rate: ${endpointStats.successRate.toFixed(2)}%`);
  });
  
  console.log(`\n⏱️  Total Test Duration: ${(totalTime / 1000).toFixed(2)}s`);
  console.log(`📈 Requests per second: ${((TOTAL_REQUESTS * 2) / (totalTime / 1000)).toFixed(2)}`);
  
  console.log('\n✅ Performance test completed!');
}

// Handle process termination
process.on('SIGINT', () => {
  console.log('\n🛑 Test interrupted by user');
  process.exit(0);
});

// Run the test
runPerformanceTest().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
