// src/fragment/fragment.component.ts
import { Component, inject, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-fragment',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header>
      <h2 (click)="count=count+1">Promo {{ count }}</h2>
      @if (loading) {
        <p>Loading data...</p>
      }
      @if (data) {
        <div>
          <h3>{{ data.title }}</h3>
          <p>User ID: {{ data.userId }}</p>
        </div>
      }
      @if (error) {
        <p style="color: red;">Error: {{ error }}</p>
      }
    </header>
  `,
})
export class FragmentComponent implements OnInit {
  private http = inject(HttpClient);
  
  count = 0;
  data: any = null;
  loading = false;
  error: string | null = null;

  ngOnInit() {
    this.loading = true;
    this.http.get('https://jsonplaceholder.typicode.com/posts/1')
      .subscribe({
        next: (response) => {
          console.log('Network call');
          this.data = response;
          this.loading = false;
        },
        error: (err) => {
          this.error = err.message;
          this.loading = false;
        }
      });
  }
}
