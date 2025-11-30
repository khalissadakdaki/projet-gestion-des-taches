import { Component, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { TodoService } from './services/todo.service';
import { Todo } from './models/todo.model';
import { MatButtonModule } from '@angular/material/button';
import { CdkDragDrop, CdkDrag, CdkDropList, moveItemInArray, transferArrayItem } from '@angular/cdk/drag-drop';

@Component({
  selector: 'app-root',
  imports: [
    CommonModule, 
    MatIconModule, 
    MatButtonModule,
    CdkDrag,
    CdkDropList
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  todos = signal<Todo[]>([]);
  isLoading = signal(true);
  isDark = signal(window.matchMedia('(prefers-color-scheme: dark)').matches);

  // Stocke les todos par catégorie pour le drag & drop
  travailTodos = signal<Todo[]>([]);
  etudeTodos = signal<Todo[]>([]);
  maisonTodos = signal<Todo[]>([]);
  diversTodos = signal<Todo[]>([]);

  constructor(private todoService: TodoService) {
    this.loadTodos();

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', e => this.isDark.set(e.matches));
    effect(() => document.documentElement.dataset['theme'] = this.isDark() ? 'dark' : 'light');
  }

  // MÉTHODES SPÉCIFIQUES POUR CHAQUE CATÉGORIE
  onDropTravail(event: CdkDragDrop<Todo[]>) {
    this.handleDrop(event, 'travail');
  }

  onDropEtude(event: CdkDragDrop<Todo[]>) {
    this.handleDrop(event, 'étude');
  }

  onDropMaison(event: CdkDragDrop<Todo[]>) {
    this.handleDrop(event, 'maison');
  }

  onDropDivers(event: CdkDragDrop<Todo[]>) {
    this.handleDrop(event, 'divers');
  }

  // GÈRE LE DROP POUR TOUTES LES CATÉGORIES
  private handleDrop(event: CdkDragDrop<Todo[]>, category: string) {
    if (event.previousContainer === event.container) {
      // Déplacement dans la même catégorie
      moveItemInArray(
        event.container.data,
        event.previousIndex,
        event.currentIndex
      );
    } else {
      // Déplacement entre catégories
      const movedTodo = event.previousContainer.data[event.previousIndex];
      
      // Met à jour la catégorie
      this.updateTodoCategory(movedTodo, category);
      
      // Transfère l'élément
      transferArrayItem(
        event.previousContainer.data,
        event.container.data,
        event.previousIndex,
        event.currentIndex
      );
    }

    // Sauvegarde l'ordre
    this.saveOrderToDatabase();
    this.saveOrderToLocalStorage();
    this.updateSignals();
  }

  // Met à jour la catégorie dans la base de données
  private updateTodoCategory(todo: Todo, newCategory: string) {
    const updatedTodo = { ...todo, category: newCategory };
    
    this.todoService.updateTodo(updatedTodo).subscribe({
      next: () => {
        console.log(`Tâche "${todo.title}" déplacée vers ${newCategory}`);
      },
      error: (error) => {
        console.error('Erreur lors de la mise à jour:', error);
        this.loadTodos(); // Recharge en cas d'erreur
      }
    });
  }

  // Sauvegarde l'ordre dans la base de données
  private saveOrderToDatabase() {
    let globalIndex = 0;
    
    // Parcourt toutes les catégories et met à jour l'ordre
    const allTodosInOrder = [
      ...this.travailTodos(),
      ...this.etudeTodos(),
      ...this.maisonTodos(),
      ...this.diversTodos()
    ];
    
    allTodosInOrder.forEach((todo, index) => {
      const updatedTodo = { ...todo, displayOrder: index };
      this.todoService.updateTodo(updatedTodo).subscribe({
        error: (error) => {
          console.error('Erreur sauvegarde ordre:', error);
        }
      });
    });
  }

  // Sauvegarde l'ordre dans localStorage
  private saveOrderToLocalStorage() {
    const orderData = {
      travail: this.travailTodos().map(t => t.id),
      etude: this.etudeTodos().map(t => t.id),
      maison: this.maisonTodos().map(t => t.id),
      divers: this.diversTodos().map(t => t.id),
      savedAt: new Date().toISOString()
    };
    
    localStorage.setItem('todos-custom-order', JSON.stringify(orderData));
  }

  // Charge l'ordre depuis localStorage
  private loadOrderFromLocalStorage(todos: Todo[]): Todo[] {
    const savedOrder = localStorage.getItem('todos-custom-order');
    
    if (!savedOrder) return todos;

    try {
      const order = JSON.parse(savedOrder);
      const orderedTodos: Todo[] = [];

      // Réorganise selon l'ordre sauvegardé
      ['travail', 'etude', 'maison', 'divers'].forEach(category => {
        const categoryIds = order[category] || [];
        categoryIds.forEach((id: number) => {
          const todo = todos.find(t => t.id === id);
          if (todo) orderedTodos.push(todo);
        });
      });

      // Ajoute les nouvelles tâches non sauvegardées
      todos.forEach(todo => {
        if (!orderedTodos.find(t => t.id === todo.id)) {
          orderedTodos.push(todo);
        }
      });

      return orderedTodos;
    } catch (error) {
      console.error('Erreur chargement ordre:', error);
      return todos;
    }
  }

  // Met à jour tous les signaux
  private updateSignals() {
    this.travailTodos.update(t => [...t]);
    this.etudeTodos.update(t => [...t]);
    this.maisonTodos.update(t => [...t]);
    this.diversTodos.update(t => [...t]);
    
    // Met à jour le tableau principal
    const allTodos = [
      ...this.travailTodos(),
      ...this.etudeTodos(),
      ...this.maisonTodos(),
      ...this.diversTodos()
    ];
    this.todos.set(allTodos);
  }

  // Met à jour les listes par catégorie quand les todos changent
  private updateCategoryTodos() {
    this.travailTodos.set(this.todos().filter(t => t.category === 'travail'));
    this.etudeTodos.set(this.todos().filter(t => t.category === 'étude'));
    this.maisonTodos.set(this.todos().filter(t => t.category === 'maison'));
    this.diversTodos.set(this.todos().filter(t => t.category === 'divers'));
  }

  // Charge les todos
  loadTodos() {
    this.todoService.getTodos().subscribe({
      next: (data) => {
        // Trie d'abord par displayOrder de la base de données
        let sortedData = data.sort((a, b) => {
          const orderA = a.displayOrder !== undefined ? a.displayOrder : (a.id || 0);
          const orderB = b.displayOrder !== undefined ? b.displayOrder : (b.id || 0);
          return orderA - orderB;
        });

        // Applique l'ordre personnalisé du localStorage
        sortedData = this.loadOrderFromLocalStorage(sortedData);

        this.todos.set(sortedData);
        this.updateCategoryTodos();
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });
  }

  // Méthode pour filtrer par catégorie (pour l'affichage)
  getTodosByCategory(category: string): Todo[] {
    switch(category) {
      case 'travail': return this.travailTodos();
      case 'étude': return this.etudeTodos();
      case 'maison': return this.maisonTodos();
      case 'divers': return this.diversTodos();
      default: return [];
    }
  }

  addTodoWithCategory(title: string, category: string) {
    if (!title.trim() || !category) {
      console.log('Veuillez remplir le titre et sélectionner une catégorie');
      return;
    }

    this.todoService.addTodo({
      title,
      completed: false,
      category,
      displayOrder: this.todos().length
    }).subscribe(todo => {
      this.todos.update(t => [...t, todo]);
      this.updateCategoryTodos();
      this.saveOrderToLocalStorage();
    });
  }

  toggle(todo: Todo) {
    this.todoService.updateTodo({ ...todo, completed: !todo.completed }).subscribe(() => {
      this.todos.update(t => t.map(x => x.id === todo.id ? { ...x, completed: !x.completed } : x));
      this.updateCategoryTodos();
    });
  }

  delete(id?: number) {
    if (!id) return;
    this.todoService.deleteTodo(id).subscribe(() => {
      this.todos.update(t => t.filter(x => x.id !== id));
      this.updateCategoryTodos();
      this.saveOrderToLocalStorage();
    });
  }

  toggleTheme() {
    this.isDark.set(!this.isDark());
  }
}